import React, { useCallback, useEffect, useState } from 'react';
import type { CheckinOutcome } from '@excursions/shared-types';
import { EmptyState, Icon, LoadingCard, StatusBadge } from '@excursions/ui-kit';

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

export const GuideCheckinApp: React.FC<GuideCheckinProps> = ({
  bffUrl,
  token,
  userRole,
  refreshNonce = 0,
  onRequireLogin,
}) => {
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

  const loadDepartures = useCallback(async () => {
    if (!token || (userRole !== 'GUIDE' && userRole !== 'ADMIN')) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${bffUrl}/guide/departures`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rows = (await res.json()) as GuideDepartureRow[];
      setDepartures(rows);
      if (rows[0] && !selectedDepId) setSelectedDepId(rows[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load guide manifest');
    } finally {
      setLoading(false);
    }
  }, [bffUrl, token, userRole, selectedDepId]);

  useEffect(() => {
    void loadDepartures();
  }, [loadDepartures, refreshNonce]);

  if (!token || (userRole !== 'GUIDE' && userRole !== 'ADMIN')) {
    return (
      <div className="rounded-3xl bg-white border border-slate-200 p-10 text-center space-y-4 max-w-lg mx-auto shadow-sm">
        <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-800 flex items-center justify-center mx-auto">
          <Icon name="shield" className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-extrabold text-slate-900">Guide Boarding Gate</h2>
        <p className="text-sm text-slate-600">
          Server-side RBAC restricts QR check-in and guest manifests to authenticated Guide or Admin accounts.
        </p>
        <button
          type="button"
          onClick={onRequireLogin}
          className="px-5 py-2.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold shadow-sm transition"
        >
          Sign in as Guide / Admin
        </button>
      </div>
    );
  }

  const handleVerify = async () => {
    if (!selectedDepId || !qrInput.trim()) return;
    setError(null);
    const res = await fetch(`${bffUrl}/guide/checkin/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ departureId: selectedDepId, qrPayload: qrInput.trim() }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.message || 'Verification error');
      return;
    }
    setVerifyResult(data);
    await loadDepartures();
  };

  const handleArrive = async (depId: string) => {
    await fetch(`${bffUrl}/guide/departures/${depId}/arrive`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    await loadDepartures();
  };

  const selectedDep = departures.find((d) => d.id === selectedDepId) ?? departures[0];
  const checkedInCount = selectedDep
    ? selectedDep.manifest.filter((m) => m.ticket_status === 'USED' || m.booking_status === 'CHECKED_IN').length
    : 0;

  return (
    <div className="space-y-6">
      <section className="rounded-3xl bg-white border border-slate-200/90 p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-center">
              <Icon name="qr" className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-700">Guide Boarding Gate</p>
              <h2 className="text-xl font-extrabold text-slate-900">Single-Use HMAC QR Verifier</h2>
            </div>
          </div>

          {selectedDep && (
            <button
              type="button"
              onClick={() => void handleArrive(selectedDep.id)}
              className="px-4 py-2.5 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold shadow-sm inline-flex items-center gap-2 transition"
            >
              <Icon name="check" className="w-4 h-4" />
              Confirm Guide Arrived at Pickup
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <select
            aria-label="Select departure"
            value={selectedDepId}
            onChange={(e) => setSelectedDepId(e.target.value)}
            className="md:col-span-5 rounded-2xl border border-slate-300 px-3.5 py-2.5 text-sm font-medium bg-stone-50"
          >
            {departures.map((d) => (
              <option key={d.id} value={d.id}>
                {d.tour_title} ({new Date(d.starts_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})
              </option>
            ))}
          </select>
          <input
            type="text"
            value={qrInput}
            onChange={(e) => setQrInput(e.target.value)}
            placeholder="Paste tourist QR payload token..."
            className="md:col-span-7 rounded-2xl border border-slate-300 px-4 py-2.5 text-sm font-mono bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleVerify()}
            className="px-5 py-2.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold shadow-sm transition"
          >
            Verify &amp; Check In Guest
          </button>
          <button
            type="button"
            onClick={() => setQrInput('eyJ0IjoidGFtcGVyZWQiLCJkIjoiYmFkIiwiZXhwIjoyMDAwMDAwMDAwLCJuIjoiMSIsInMiOiIwMCJ9')}
            className="px-3.5 py-2.5 rounded-2xl border border-slate-200 bg-stone-50 text-xs font-semibold text-slate-700 hover:bg-stone-100 transition"
          >
            Test Tampered QR
          </button>
        </div>

        {error && <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-sm text-rose-900">{error}</div>}

        {verifyResult && (
          <div
            data-testid="checkin-verify-result"
            className={`rounded-2xl border-2 p-4 flex items-center justify-between gap-4 ${
              verifyResult.result === 'VALID'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                : 'bg-rose-50 border-rose-300 text-rose-950'
            }`}
          >
            <div className="flex items-center gap-3">
              <Icon name={verifyResult.result === 'VALID' ? 'check' : 'alert'} className="w-6 h-6 shrink-0" />
              <div>
                <p className="text-sm font-extrabold">Check-In Result: {verifyResult.result}</p>
                <p className="text-xs opacity-80">
                  Ticket: {verifyResult.ticketId ?? 'N/A'} {verifyResult.seats ? `· ${verifyResult.seats} seat(s)` : ''}
                </p>
              </div>
            </div>
            <StatusBadge
              label={verifyResult.result}
              tone={verifyResult.result === 'VALID' ? 'emerald' : 'rose'}
            />
          </div>
        )}
      </section>

      {loading ? (
        <LoadingCard />
      ) : !selectedDep ? (
        <EmptyState title="No departures assigned" subtitle="Switch to Admin or run make demo to seed departures." />
      ) : (
        <section className="rounded-3xl bg-white border border-slate-200/90 p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-extrabold text-slate-900">Manifest · {selectedDep.tour_title}</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {selectedDep.pickup_point_name} · Status: <strong>{selectedDep.status}</strong> · Guide Arrived:{' '}
                {selectedDep.guide_arrived_at ? new Date(selectedDep.guide_arrived_at).toLocaleTimeString() : 'Pending'}
              </p>
            </div>
            <StatusBadge
              label={`${checkedInCount} / ${selectedDep.manifest.length} Checked In`}
              tone={checkedInCount === selectedDep.manifest.length && selectedDep.manifest.length > 0 ? 'emerald' : 'sky'}
            />
          </div>

          {selectedDep.manifest.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">No confirmed guests on this departure yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {selectedDep.manifest.map((m) => {
                const checked = m.ticket_status === 'USED' || m.booking_status === 'CHECKED_IN';
                return (
                  <div
                    key={m.booking_id}
                    className="rounded-2xl border border-slate-200 bg-stone-50/80 p-4 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-emerald-800 text-white text-xs font-extrabold flex items-center justify-center">
                        {m.guest_name
                          .split(' ')
                          .map((p) => p[0])
                          .join('')
                          .slice(0, 2)}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-900">{m.guest_name}</p>
                        <p className="text-xs text-slate-500">{m.seats} seat(s)</p>
                      </div>
                    </div>
                    <StatusBadge
                      label={m.ticket_status ?? m.booking_status}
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
