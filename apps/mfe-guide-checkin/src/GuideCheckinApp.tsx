import React, { useCallback, useEffect, useState } from 'react';
import type { CheckinOutcome } from '@excursions/shared-types';
import { EmptyState, LoadingCard, StatusBadge } from '@excursions/ui-kit';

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
      <div className="rounded-2xl bg-white border border-slate-200 p-6 text-center space-y-3">
        <h2 className="text-lg font-bold text-slate-900">Guide Check-In &amp; Manifest</h2>
        <p className="text-sm text-slate-600">
          Server-side RBAC restricts boarding check-in to authenticated Guide or Admin accounts.
        </p>
        <button
          type="button"
          onClick={onRequireLogin}
          className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-sm font-semibold"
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

  return (
    <div className="space-y-5">
      <section className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase text-emerald-700">Guide Boarding Gate</p>
            <h2 className="text-xl font-bold text-slate-900">Single-Use HMAC QR Verifier</h2>
          </div>
          {selectedDep && (
            <button
              type="button"
              onClick={() => void handleArrive(selectedDep.id)}
              className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold"
            >
              Confirm Guide Arrived at Pickup
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <select
            aria-label="Select departure"
            value={selectedDepId}
            onChange={(e) => setSelectedDepId(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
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
            placeholder="Paste scanned QR payload token..."
            className="md:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleVerify()}
            className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold"
          >
            Verify &amp; Check In Guest
          </button>
          <button
            type="button"
            onClick={() => setQrInput('eyJ0IjoidGFtcGVyZWQiLCJkIjoiYmFkIiwiZXhwIjoyMDAwMDAwMDAwLCJuIjoiMSIsInMiOiIwMCJ9')}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-700 hover:bg-slate-50"
          >
            Load Tampered QR Sample
          </button>
        </div>

        {error && <div className="rounded-xl bg-rose-50 border border-rose-300 p-3 text-sm text-rose-900">{error}</div>}

        {verifyResult && (
          <div
            data-testid="checkin-verify-result"
            className={`rounded-xl border p-4 flex items-center justify-between ${
              verifyResult.result === 'VALID'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                : 'bg-rose-50 border-rose-300 text-rose-950'
            }`}
          >
            <div>
              <p className="text-sm font-bold">Outcome: {verifyResult.result}</p>
              <p className="text-xs">
                Ticket: {verifyResult.ticketId ?? 'N/A'} {verifyResult.seats ? `· ${verifyResult.seats} seat(s)` : ''}
              </p>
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
        <EmptyState title="No departures assigned" subtitle="Switch to Admin or seed demo data." />
      ) : (
        <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900">Manifest: {selectedDep.tour_title}</h3>
              <p className="text-xs text-slate-600">
                Pickup: {selectedDep.pickup_point_name} · Status: {selectedDep.status} · Guide Arrived:{' '}
                {selectedDep.guide_arrived_at ? new Date(selectedDep.guide_arrived_at).toLocaleTimeString() : 'Pending'}
              </p>
            </div>
            <StatusBadge label={`${selectedDep.manifest.length} bookings`} tone="sky" />
          </div>

          {selectedDep.manifest.length === 0 ? (
            <p className="text-sm text-slate-500">No confirmed guests on this departure yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {selectedDep.manifest.map((m) => (
                <div key={m.booking_id} className="py-2.5 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-semibold text-slate-900">{m.guest_name}</p>
                    <p className="text-xs text-slate-500">{m.seats} seat(s)</p>
                  </div>
                  <StatusBadge
                    label={m.ticket_status ?? m.booking_status}
                    tone={m.ticket_status === 'USED' || m.booking_status === 'CHECKED_IN' ? 'emerald' : 'amber'}
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export default GuideCheckinApp;
