import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { QrTicketDto } from '@excursions/shared-types';

export const StatusBadge: React.FC<{
  label: string;
  tone?: 'emerald' | 'amber' | 'rose' | 'slate' | 'sky';
}> = ({ label, tone = 'slate' }) => {
  const styles: Record<string, string> = {
    emerald: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    amber: 'bg-amber-100 text-amber-900 border-amber-300',
    rose: 'bg-rose-100 text-rose-900 border-rose-300',
    sky: 'bg-sky-100 text-sky-900 border-sky-300',
    slate: 'bg-slate-100 text-slate-800 border-slate-300',
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${styles[tone]}`}>
      {label}
    </span>
  );
};

export const SimulationBadge: React.FC<{ mode: 'GEMINI' | 'SIMULATION'; modelName?: string }> = ({
  mode,
  modelName,
}) => {
  if (mode === 'SIMULATION') {
    return (
      <span
        data-testid="ai-mode-badge"
        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-950 border border-amber-400"
      >
        <span className="h-2 w-2 rounded-full bg-amber-600" />
        SIMULATION MODE {modelName ? `(${modelName})` : ''}
      </span>
    );
  }
  return (
    <span
      data-testid="ai-mode-badge"
      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-950 border border-emerald-400"
    >
      <span className="h-2 w-2 rounded-full bg-emerald-600" />
      GEMINI LIVE ({modelName || 'gemini'})
    </span>
  );
};

export const QrTicketCard: React.FC<{
  ticket: QrTicketDto;
  tourTitle?: string;
  startsAt?: string;
  pickupPointName?: string;
  seats?: number;
  onTrackPickup?: () => void;
}> = ({ ticket, tourTitle, startsAt, pickupPointName, seats, onTrackPickup }) => {
  const [svgDataUrl, setSvgDataUrl] = useState<string>('');

  useEffect(() => {
    void QRCode.toDataURL(ticket.qrPayload, { width: 220, margin: 1 }).then(setSvgDataUrl).catch(() => undefined);
  }, [ticket.qrPayload]);

  const tone =
    ticket.status === 'ACTIVE' ? 'emerald' : ticket.status === 'USED' ? 'sky' : 'rose';

  return (
    <div
      data-testid="qr-ticket-card"
      className="bg-white rounded-2xl border-2 border-emerald-700/20 shadow-lg overflow-hidden max-w-md w-full"
    >
      <div className="bg-gradient-to-r from-emerald-800 to-teal-700 text-white px-5 py-4 flex items-center justify-between">
        <div>
          <p className="text-xs uppercase tracking-wider text-emerald-100">Kerala Excursions Boarding Pass</p>
          <h3 className="text-base font-bold leading-snug">{tourTitle ?? 'Confirmed Tour Pass'}</h3>
        </div>
        <StatusBadge label={ticket.status} tone={tone} />
      </div>

      <div className="p-5 flex flex-col items-center gap-4">
        <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
          {svgDataUrl ? (
            <img src={svgDataUrl} alt="Boarding QR Code" className="w-48 h-48" />
          ) : (
            <div className="w-48 h-48 flex items-center justify-center text-xs text-slate-500">Generating QR...</div>
          )}
        </div>

        <div className="w-full text-sm space-y-1.5 text-slate-700">
          {pickupPointName && (
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Pickup Point</span>
              <span className="font-semibold text-right">{pickupPointName}</span>
            </div>
          )}
          {startsAt && (
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Departure</span>
              <span className="font-semibold">{new Date(startsAt).toLocaleString()}</span>
            </div>
          )}
          {seats !== undefined && (
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Seats</span>
              <span className="font-semibold">{seats}</span>
            </div>
          )}
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Expires</span>
            <span className="font-medium">{new Date(ticket.expiresAt).toLocaleTimeString()}</span>
          </div>
        </div>

        <div className="w-full bg-slate-100 rounded-lg p-2.5 text-[11px] font-mono text-slate-700 break-all">
          <div className="flex items-center justify-between mb-1">
            <span className="font-sans font-semibold text-slate-600">HMAC Signed Payload (Zero PII)</span>
            <button
              type="button"
              onClick={() => void navigator.clipboard?.writeText(ticket.qrPayload)}
              className="text-emerald-700 font-sans font-semibold hover:underline"
            >
              Copy token
            </button>
          </div>
          {ticket.qrPayload}
        </div>

        {onTrackPickup && (
          <button
            type="button"
            onClick={onTrackPickup}
            className="w-full py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm transition"
          >
            Track Live Pickup Map
          </button>
        )}
      </div>
    </div>
  );
};

export const EmptyState: React.FC<{ title: string; subtitle: string }> = ({ title, subtitle }) => (
  <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
    <p className="text-base font-semibold text-slate-900">{title}</p>
    <p className="text-sm text-slate-600 mt-1">{subtitle}</p>
  </div>
);

export const LoadingCard: React.FC<{ label?: string }> = ({ label = 'Loading live Kerala data...' }) => (
  <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center animate-pulse">
    <p className="text-sm font-medium text-slate-600">{label}</p>
  </div>
);
