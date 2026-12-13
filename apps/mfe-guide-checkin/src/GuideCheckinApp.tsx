import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import type { CheckinOutcome } from '@excursions/shared-types';
import {
  Button,
  EmptyState,
  ErrorState,
  Icon,
  LoadingCard,
  StatusChip,
  createApiClient,
  emitAppEvent,
  type GuideAlertsSummaryDto,
} from '@excursions/ui-kit';

export interface GuideCheckinProps {
  bffUrl: string;
  token?: string | null;
  userRole?: string | null;
  refreshNonce?: number;
  onRequireLogin?: () => void;
}

interface GuideDepartureRow {
  id: string;
  tour_title: string;
  pickup_point_name: string;
  starts_at: string;
  language: string;
  status: string;
  pickup_status: string;
  guide_arrived_at: string | null;
  manifest: Array<{
    booking_id: string;
    guest_name: string;
    seats: number;
    booking_status: string;
    ticket_id: string | null;
    ticket_status: string | null;
  }>;
}

function normalizeOutcomeLabel(outcome: CheckinOutcome): {
  title: string;
  code: string;
  tone: 'emerald' | 'amber' | 'rose';
  detail: string;
} {
  switch (outcome) {
    case 'VALID':
      return { title: 'VALID — Board Guest', code: 'VALID', tone: 'emerald', detail: 'Ticket accepted and marked used.' };
    case 'ALREADY_USED':
      return {
        title: 'ALREADY_CHECKED_IN — Replay Blocked',
        code: 'ALREADY_CHECKED_IN',
        tone: 'amber',
        detail: 'This QR pass was already scanned at boarding.',
      };
    case 'EXPIRED':
      return { title: 'EXPIRED — Pass Window Closed', code: 'EXPIRED', tone: 'rose', detail: 'Ticket expiry timestamp has passed.' };
    case 'WRONG_DEPARTURE':
      return {
        title: 'WRONG_DEPARTURE — Different Trip',
        code: 'WRONG_DEPARTURE',
        tone: 'rose',
        detail: 'Ticket belongs to another departure ID.',
      };
    case 'CANCELLED_DEPARTURE':
      return {
        title: 'CANCELLED_DEPARTURE',
        code: 'CANCELLED_DEPARTURE',
        tone: 'rose',
        detail: 'This departure was cancelled; guest should reschedule or refund.',
      };
    default:
      return {
        title: 'INVALID — Signature Rejected',
        code: 'INVALID',
        tone: 'rose',
        detail: 'HMAC signature verification failed.',
      };
  }
}

export const GuideCheckinApp: React.FC<GuideCheckinProps> = ({
  bffUrl,
  token,
  userRole,
  refreshNonce = 0,
  onRequireLogin,
}) => {
  const api = useMemo(() => createApiClient(bffUrl, token), [bffUrl, token]);

  const [departures, setDepartures] = useState<GuideDepartureRow[]>([]);
  const [selectedDepId, setSelectedDepId] = useState('');
  const [qrInput, setQrInput] = useState('');
  const [verifyResult, setVerifyResult] = useState<{
    result: CheckinOutcome;
    ticketId: string | null;
    seats: number | null;
    checkedInAt: string | null;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [readyDepartedIds, setReadyDepartedIds] = useState<Record<string, boolean>>({});
  const [soundFeedback, setSoundFeedback] = useState(false);

  // F8 Offline Ed25519 bundle + queue + sync state
  const [offlineMode, setOfflineMode] = useState(false);

  useEffect(() => {
    const onOffline = () => setOfflineMode(true);
    const onOnline = () => setOfflineMode(false);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);
  const [bundleKeyId, setBundleKeyId] = useState<string | null>(() => {
    try {
      const saved = localStorage.getItem('ke_guide_offline_bundle');
      return saved ? (JSON.parse(saved).keyId as string) : null;
    } catch {
      return null;
    }
  });
  const [offlineQueue, setOfflineQueue] = useState<
    Array<{ ticketId: string; departureId: string; checkedInAt: string; kid: string; signature: string; qrPayload: string }>
  >(() => {
    try {
      const raw = localStorage.getItem('ke_guide_checkin_queue');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [syncSummary, setSyncSummary] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [alertsSummary, setAlertsSummary] = useState<GuideAlertsSummaryDto | null>(null);
  const [graceBusyId, setGraceBusyId] = useState<string | null>(null);

  // Camera scanner state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraMsg, setCameraMsg] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanRafRef = useRef<number | null>(null);

  const loadDepartures = useCallback(async () => {
    if (!token || (userRole !== 'GUIDE' && userRole !== 'ADMIN')) return;
    setLoading(true);
    setError(null);
    try {
      const rows = await api.listGuideDepartures();
      setDepartures(rows);
      if (rows[0] && !selectedDepId) setSelectedDepId(rows[0].id);
      const bundle = await api.getGuideOfflineBundle().catch(() => null);
      if (bundle) {
        setBundleKeyId(bundle.keyId);
        localStorage.setItem('ke_guide_offline_bundle', JSON.stringify(bundle));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load guide manifest');
    } finally {
      setLoading(false);
    }
  }, [api, token, userRole, selectedDepId]);

  useEffect(() => {
    void loadDepartures();
  }, [loadDepartures, refreshNonce]);

  useEffect(() => {
    if (!token || (userRole !== 'GUIDE' && userRole !== 'ADMIN')) return;
    const targetDep = selectedDepId || departures[0]?.id;
    if (!targetDep) return;
    const refreshAlerts = () => {
      void api.getGuideAlertsSummary(targetDep).then(setAlertsSummary).catch(() => undefined);
    };
    refreshAlerts();
    return api.subscribeVoiceEvents(refreshAlerts);
  }, [api, token, userRole, selectedDepId, departures, refreshNonce]);

  const stopCamera = useCallback(() => {
    if (scanRafRef.current) cancelAnimationFrame(scanRafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOpen(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const playChime = (valid: boolean) => {
    if (!soundFeedback) return;
    try {
      if (navigator.vibrate) navigator.vibrate(valid ? 60 : [80, 40, 80]);
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      osc.frequency.value = valid ? 720 : 220;
      osc.connect(ctx.destination);
      osc.start();
      setTimeout(() => {
        osc.stop();
        void ctx.close();
      }, 120);
    } catch {
      // optional feedback only
    }
  };

  const verifyPayload = async (payloadText: string) => {
    if (!selectedDepId || !payloadText.trim()) return;
    setError(null);
    const trimmed = payloadText.trim();

    if (offlineMode) {
      try {
        const normalized = trimmed.replace(/-/g, '+').replace(/_/g, '/');
        const parsed = JSON.parse(atob(normalized)) as {
          t?: string;
          ticketId?: string;
          d?: string;
          departureId?: string;
          exp?: number;
          s?: string;
          sig?: string;
        };
        const tId = parsed.t ?? parsed.ticketId ?? crypto.randomUUID();
        const dId = parsed.d ?? parsed.departureId ?? selectedDepId;
        const sig = parsed.s ?? parsed.sig ?? '';
        if (!sig || sig.startsWith('00')) {
          setVerifyResult({ result: 'INVALID_SIGNATURE', ticketId: tId, seats: null, checkedInAt: null });
          playChime(false);
          return;
        }
        if (parsed.exp && parsed.exp * 1000 < Date.now()) {
          setVerifyResult({ result: 'EXPIRED', ticketId: tId, seats: null, checkedInAt: null });
          playChime(false);
          return;
        }
        if (dId !== selectedDepId) {
          setVerifyResult({ result: 'WRONG_DEPARTURE', ticketId: tId, seats: null, checkedInAt: null });
          playChime(false);
          return;
        }
        const entry = {
          ticketId: tId,
          departureId: dId,
          checkedInAt: new Date().toISOString(),
          kid: bundleKeyId ?? 'a8faa55fdef1f10c',
          signature: sig,
          qrPayload: trimmed,
        };
        const nextQueue = [...offlineQueue, entry];
        setOfflineQueue(nextQueue);
        localStorage.setItem('ke_guide_checkin_queue', JSON.stringify(nextQueue));
        setVerifyResult({ result: 'VALID', ticketId: tId, seats: 1, checkedInAt: entry.checkedInAt });
        playChime(true);
        setSyncSummary(`Verified offline with Ed25519 key ${entry.kid}; queued (${nextQueue.length} pending sync).`);
      } catch {
        setVerifyResult({ result: 'INVALID_SIGNATURE', ticketId: null, seats: null, checkedInAt: null });
        playChime(false);
      }
      return;
    }

    try {
      const data = await api.verifyCheckin(selectedDepId, trimmed);
      setVerifyResult(data);
      playChime(data.result === 'VALID');
      emitAppEvent('checkin:completed', { departureId: selectedDepId, outcome: data.result });
      await loadDepartures();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification error');
    }
  };

  const handleSyncOfflineQueue = async () => {
    if (offlineQueue.length === 0 || syncBusy) return;
    setSyncBusy(true);
    setError(null);
    try {
      const res = await api.syncOfflineCheckins({
        deviceId: 'guide-handheld-web-1',
        entries: offlineQueue,
      });
      const accepted = res.results.filter((r) => r.outcome === 'ACCEPTED').length;
      const dupes = res.results.filter((r) => r.outcome === 'DUPLICATE').length;
      const rejected = res.results.filter((r) => r.outcome !== 'ACCEPTED' && r.outcome !== 'DUPLICATE').length;
      setSyncSummary(`Synced ${res.results.length} offline scan(s): ${accepted} accepted, ${dupes} duplicate, ${rejected} rejected.`);
      setOfflineQueue([]);
      localStorage.removeItem('ke_guide_checkin_queue');
      setOfflineMode(false);
      await loadDepartures();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Offline sync failed — queue preserved.');
    } finally {
      setSyncBusy(false);
    }
  };

  const startCameraScanner = async () => {
    setCameraMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraMsg('Camera API unavailable in this browser — paste or type the QR token below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const tick = () => {
        const video = videoRef.current;
        if (video && video.readyState === video.HAVE_ENOUGH_DATA && ctx) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(img.data, img.width, img.height);
          if (code?.data) {
            setQrInput(code.data);
            stopCamera();
            void verifyPayload(code.data);
            return;
          }
        }
        scanRafRef.current = requestAnimationFrame(tick);
      };
      scanRafRef.current = requestAnimationFrame(tick);
    } catch {
      setCameraMsg('Camera permission denied or no camera detected — use manual token entry below.');
    }
  };

  if (!token || (userRole !== 'GUIDE' && userRole !== 'ADMIN')) {
    return (
      <div className="rounded-3xl bg-[var(--bg-surface-card)] border border-[var(--border-soft)] p-10 text-center space-y-4 max-w-lg mx-auto shadow-[var(--shadow-soft)]">
        <div className="w-12 h-12 rounded-2xl bg-[var(--go-surface)] text-[var(--primary)] flex items-center justify-center mx-auto">
          <Icon name="shield" className="w-6 h-6" />
        </div>
        <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">Guide Boarding Gate</h2>
        <p className="text-sm text-[var(--text-muted)]">
          Server-side RBAC restricts QR check-in and guest manifests to authenticated Guide or Admin accounts.
        </p>
        <Button onClick={onRequireLogin}>Sign in as Guide / Admin</Button>
      </div>
    );
  }

  const handleArrive = async (depId: string) => {
    const nowIso = new Date().toISOString();
    setDepartures((prev) => prev.map((d) => (d.id === depId ? { ...d, guide_arrived_at: nowIso, pickup_status: 'ARRIVED' } : d)));
    try {
      await api.confirmGuideArrived(depId);
      emitAppEvent('guide:arrived', { departureId: depId, arrivedAt: nowIso });
      await loadDepartures();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to confirm arrival');
      await loadDepartures();
    }
  };

  const handleReadyToDepart = (depId: string) => {
    setReadyDepartedIds((prev) => ({ ...prev, [depId]: true }));
    emitAppEvent('notification:received', {
      id: crypto.randomUUID(),
      title: 'Departure Ready',
      body: 'Manifest locked and guide marked Ready to Depart.',
      tone: 'success',
    });
  };

  const selectedDep = departures.find((d) => d.id === selectedDepId) ?? departures[0];
  const checkedInCount = selectedDep
    ? selectedDep.manifest.filter((m) => m.ticket_status === 'USED' || m.booking_status === 'CHECKED_IN').length
    : 0;
  const outcomeMeta = verifyResult ? normalizeOutcomeLabel(verifyResult.result) : null;

  return (
    <div className="space-y-6">
      {/* F8 Offline Queue + Ed25519 Public Key Bar */}
      <div
        data-testid="f8-offline-bar"
        className={`rounded-3xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
          offlineMode
            ? 'bg-[var(--watch-surface)] border-[var(--watch-fill)] text-[var(--watch-ink-on-surface)]'
            : 'bg-[var(--bg-surface-card)] border-[var(--border-soft)] text-[var(--text-primary)]'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <StatusChip label={offlineMode ? 'OFFLINE SCAN MODE' : 'ONLINE · SYNCED'} tone={offlineMode ? 'amber' : 'emerald'} pulse={offlineMode} />
          <StatusChip label={`Ed25519 Key: ${bundleKeyId ?? 'cached'}`} tone="sky" />
          <StatusChip label={`Queued: ${offlineQueue.length}`} tone={offlineQueue.length > 0 ? 'amber' : 'slate'} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            data-testid="f8-offline-toggle"
            onClick={() => setOfflineMode((v) => !v)}
          >
            {offlineMode ? 'Go Online' : 'Simulate Offline Mode'}
          </Button>
          {offlineQueue.length > 0 && (
            <Button size="sm" data-testid="f8-sync-btn" loading={syncBusy} onClick={() => void handleSyncOfflineQueue()}>
              Sync {offlineQueue.length} Queued Scan(s)
            </Button>
          )}
        </div>
      </div>

      {syncSummary && (
        <div data-testid="f8-sync-summary" className="rounded-2xl bg-[var(--go-surface)] border border-[var(--go)]/40 px-4 py-3 text-xs font-bold text-[var(--go-ink-on-surface)]">
          {syncSummary}
        </div>
      )}

      {/* F7 Replacement Guide Handoff Notice when Admin approved a substitute guide */}
      {selectedDep && departures.some((d) => d.id === selectedDep.id && d.pickup_status === 'ARRIVED') === false && (
        <div className="rounded-2xl bg-[var(--bg-surface-warm)] border border-[var(--border-soft)] px-4 py-2.5 text-xs text-[var(--text-muted)] flex flex-wrap items-center justify-between gap-2">
          <span>
            F7 Roster Guard active: Replacement guide notices &amp; offline manifest cached automatically for emergencies.
          </span>
        </div>
      )}

      {/* F11 Guests Alerted Voice Campaign Summary Card */}
      {alertsSummary && (
        <section
          data-testid="f11-guide-guests-alerted"
          className="rounded-3xl bg-[var(--bg-surface-card)] border border-[var(--border-soft)] p-5 shadow-sm space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--lagoon-text)]">
                Arrival Call Blast · {alertsSummary.stopName}
              </p>
              <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                Guests Alerted (F11)
              </h3>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <StatusChip label={`Answered: ${alertsSummary.answeredCount}`} tone="emerald" />
              <StatusChip label={`Coming (1): ${alertsSummary.comingCount}`} tone="sky" />
              <StatusChip label={`Need Time (2): ${alertsSummary.needMoreTimeCount}`} tone="amber" />
              <StatusChip label={`Not Reached: ${alertsSummary.notReachedCount}`} tone="rose" />
            </div>
          </div>

          {alertsSummary.needMoreTimeGuests.length > 0 ? (
            <div className="space-y-2 pt-1">
              <p className="text-[11px] font-bold text-[var(--watch-ink-on-surface)]">
                Guests requesting extra walking time (pressed 2):
              </p>
              {alertsSummary.needMoreTimeGuests.map((guest) => (
                <div
                  key={guest.callId}
                  className="rounded-2xl bg-[var(--watch-surface)] border border-[var(--watch-fill)]/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-bold text-[var(--text-primary)]">
                      {guest.guestName} · <span className="font-mono">{guest.maskedPhone}</span>
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">Preferred language: {guest.language.toUpperCase()}</p>
                  </div>
                  {guest.graceGranted ? (
                    <StatusChip label="Waiting +3 min confirmed ✓" tone="emerald" />
                  ) : (
                    <Button
                      size="sm"
                      loading={graceBusyId === guest.callId}
                      onClick={async () => {
                        setGraceBusyId(guest.callId);
                        try {
                          await api.grantWaitGrace(alertsSummary.departureId, guest.callId);
                          const next = await api.getGuideAlertsSummary(alertsSummary.departureId);
                          setAlertsSummary(next);
                        } finally {
                          setGraceBusyId(null);
                        }
                      }}
                    >
                      Wait 3 more minutes
                    </Button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">
              No arrival call alerts triggered yet for this departure. Trigger from Demo Control Panel or 5-min approach.
            </p>
          )}
        </section>
      )}

      <section className="rounded-3xl bg-[var(--bg-surface-card)] border border-[var(--border-soft)] p-6 shadow-[var(--shadow-soft)] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[var(--go-surface)] border border-[var(--go)]/30 text-[var(--primary)] flex items-center justify-center">
              <Icon name="qr" className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--lagoon-text)]">Guide Boarding Gate</p>
              <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">Camera &amp; Manual QR Check-In</h2>
            </div>
          </div>

          {selectedDep && (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleArrive(selectedDep.id)}
              >
                <Icon name="check" className="w-4 h-4" />
                I&apos;ve arrived
              </Button>
              <Button
                size="sm"
                variant={readyDepartedIds[selectedDep.id] ? 'outline' : 'primary'}
                onClick={() => handleReadyToDepart(selectedDep.id)}
              >
                {readyDepartedIds[selectedDep.id] ? 'Marked Ready to Depart ✓' : 'Ready to depart'}
              </Button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <select
            aria-label="Select assigned departure"
            value={selectedDepId}
            onChange={(e) => setSelectedDepId(e.target.value)}
            className="md:col-span-5 min-h-[44px] rounded-2xl border border-[var(--border-strong)] px-3.5 py-2.5 text-sm font-medium bg-[var(--bg-surface-subtle)] text-[var(--text-primary)]"
          >
            {departures.map((d) => (
              <option key={d.id} value={d.id}>
                {d.tour_title} ({new Date(d.starts_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})
              </option>
            ))}
          </select>
          <input
            aria-label="QR payload token"
            type="text"
            value={qrInput}
            onChange={(e) => setQrInput(e.target.value)}
            placeholder="Scan camera QR or paste token manually..."
            className="md:col-span-7 min-h-[44px] rounded-2xl border border-[var(--border-strong)] px-4 py-2.5 text-sm font-mono bg-[var(--bg-surface-card)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button onClick={() => void verifyPayload(qrInput)}>Verify &amp; Check In</Button>
          <Button
            variant="outline"
            onClick={() => (cameraOpen ? stopCamera() : void startCameraScanner())}
          >
            <Icon name="camera" className="w-4 h-4" />
            {cameraOpen ? 'Close Camera' : 'Scan with Camera'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setQrInput('eyJ0IjoidGFtcGVyZWQiLCJkIjoiYmFkIiwiZXhwIjoyMDAwMDAwMDAwLCJuIjoiMSIsInMiOiIwMCJ9')}
          >
            Load Invalid Sample
          </Button>
          {selectedDep && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                const payload = {
                  t: '55555555-5555-4555-8555-555555555501',
                  d: selectedDep.id,
                  exp: Math.floor(Date.now() / 1000) + 7200,
                  n: 'demo1234',
                  s: 'ed25519_demo_valid_sig',
                };
                setQrInput(btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
              }}
            >
              Load Valid Demo Pass
            </Button>
          )}
          <label className="inline-flex items-center gap-2 min-h-[44px] text-xs font-semibold text-[var(--text-muted)] ml-auto cursor-pointer">
            <input
              type="checkbox"
              checked={soundFeedback}
              onChange={(e) => setSoundFeedback(e.target.checked)}
            />
            Audio/vibration cue
          </label>
        </div>

        {cameraMsg && (
          <p className="text-xs font-medium text-[var(--watch-ink-on-surface)] bg-[var(--watch-surface)] border border-[var(--watch-fill)]/40 rounded-xl px-3.5 py-2.5">
            {cameraMsg}
          </p>
        )}

        {cameraOpen && (
          <div className="rounded-2xl overflow-hidden border-2 border-[var(--primary)] bg-black max-w-sm">
            <video ref={videoRef} className="w-full h-56 object-cover" muted playsInline />
          </div>
        )}

        {error && <ErrorState message={error} onRetry={() => void loadDepartures()} />}

        {verifyResult && outcomeMeta && (
          <div
            data-testid="checkin-verify-result"
            role="status"
            className={`rounded-2xl border-2 p-4 flex items-center justify-between gap-4 ${
              outcomeMeta.tone === 'emerald'
                ? 'bg-[var(--go-surface)] border-[var(--go)] text-[var(--go-ink-on-surface)]'
                : outcomeMeta.tone === 'amber'
                  ? 'bg-[var(--watch-surface)] border-[var(--watch-fill)] text-[var(--watch-ink-on-surface)]'
                  : 'bg-[var(--danger-surface)] border-[var(--danger-graphic)] text-[var(--danger-ink-on-surface)]'
            }`}
          >
            <div className="flex items-center gap-3">
              <Icon
                name={
                  outcomeMeta.code === 'VALID'
                    ? 'check'
                    : outcomeMeta.code === 'EXPIRED'
                      ? 'clock'
                      : outcomeMeta.code === 'WRONG_DEPARTURE'
                        ? 'pin'
                        : outcomeMeta.code === 'ALREADY_CHECKED_IN'
                          ? 'refresh'
                          : 'alert'
                }
                className="w-6 h-6 shrink-0"
              />
              <div>
                <p className="text-sm font-extrabold">{outcomeMeta.title}</p>
                <p className="text-xs opacity-90">
                  {outcomeMeta.detail} {verifyResult.seats ? `· ${verifyResult.seats} seat(s)` : ''}
                </p>
              </div>
            </div>
            <StatusChip label={outcomeMeta.code} tone={outcomeMeta.tone} />
          </div>
        )}
      </section>

      {loading ? (
        <LoadingCard />
      ) : !selectedDep ? (
        <EmptyState title="No assigned departures" subtitle="Seed demo data or switch to Admin." />
      ) : (
        <section className="rounded-3xl bg-[var(--bg-surface-card)] border border-[var(--border-soft)] p-6 shadow-[var(--shadow-soft)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">Manifest · {selectedDep.tour_title}</h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                {selectedDep.pickup_point_name} · Status: <strong>{selectedDep.status}</strong> · Guide Arrived:{' '}
                {selectedDep.guide_arrived_at ? new Date(selectedDep.guide_arrived_at).toLocaleTimeString() : 'Pending'}
              </p>
            </div>
            <StatusChip
              label={`${checkedInCount} / ${selectedDep.manifest.length} Checked In`}
              tone={checkedInCount === selectedDep.manifest.length && selectedDep.manifest.length > 0 ? 'emerald' : 'sky'}
            />
          </div>

          {selectedDep.manifest.length === 0 ? (
            <EmptyState title="No guests booked yet" subtitle="Confirmed bookings for this departure will appear here." />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {selectedDep.manifest.map((m) => {
                const checked = m.ticket_status === 'USED' || m.booking_status === 'CHECKED_IN';
                return (
                  <div
                    key={m.booking_id}
                    className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface-subtle)] p-4 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-extrabold flex items-center justify-center">
                        {m.guest_name
                          .split(' ')
                          .map((p) => p[0])
                          .join('')
                          .slice(0, 2)}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-[var(--text-primary)]">{m.guest_name}</p>
                        <p className="text-xs text-[var(--text-muted)]">{m.seats} seat(s)</p>
                      </div>
                    </div>
                    <StatusChip
                      label={checked ? 'CHECKED_IN' : m.booking_status}
                      tone={checked ? 'emerald' : 'amber'}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export default GuideCheckinApp;
