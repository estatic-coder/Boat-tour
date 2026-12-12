import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { QrTicketDto } from '@excursions/shared-types';

export const Icon: React.FC<{
  name:
    | 'pin'
    | 'compass'
    | 'boat'
    | 'mountain'
    | 'walk'
    | 'qr'
    | 'shield'
    | 'alert'
    | 'bus'
    | 'rain'
    | 'refresh'
    | 'check'
    | 'clock'
    | 'sparkles'
    | 'star'
    | 'user'
    | 'chevronRight';
  className?: string;
}> = ({ name, className = 'w-4 h-4' }) => {
  const common = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    'aria-hidden': true,
  };
  switch (name) {
    case 'pin':
      return (
        <svg {...common}>
          <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
          <circle cx="12" cy="10" r="3" />
        </svg>
      );
    case 'compass':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="10" />
          <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
        </svg>
      );
    case 'boat':
      return (
        <svg {...common}>
          <path d="M2 20a2.4 2.4 0 0 0 2 1 2.4 2.4 0 0 0 2-1 2.4 2.4 0 0 1 2-1 2.4 2.4 0 0 1 2 1 2.4 2.4 0 0 0 2 1 2.4 2.4 0 0 0 2-1 2.4 2.4 0 0 1 2-1 2.4 2.4 0 0 1 2 1 2.4 2.4 0 0 0 2 1 2.4 2.4 0 0 0 2-1" />
          <path d="M4 17l-1-5h18l-2 5" />
          <path d="M12 12V4l6 5H12" />
        </svg>
      );
    case 'mountain':
      return (
        <svg {...common}>
          <path d="m8 3 4 8 5-5 5 15H2L8 3z" />
        </svg>
      );
    case 'walk':
      return (
        <svg {...common}>
          <circle cx="13" cy="4" r="2" />
          <path d="m10 10 2-2 3 3 3-1" />
          <path d="m7 21 3-6 2-3" />
          <path d="m15 21-2-6" />
        </svg>
      );
    case 'qr':
      return (
        <svg {...common}>
          <rect width="5" height="5" x="3" y="3" rx="1" />
          <rect width="5" height="5" x="16" y="3" rx="1" />
          <rect width="5" height="5" x="3" y="16" rx="1" />
          <path d="M21 16h-3a2 2 0 0 0-2 2v3" />
          <path d="M21 21v.01" />
          <path d="M12 7v3a2 2 0 0 1-2 2H7" />
          <path d="M3 12h.01" />
          <path d="M12 3h.01" />
          <path d="M12 16v.01" />
          <path d="M16 12h1" />
          <path d="M21 12v.01" />
          <path d="M12 21v-1" />
        </svg>
      );
    case 'shield':
      return (
        <svg {...common}>
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
    case 'alert':
      return (
        <svg {...common}>
          <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
          <path d="M12 9v4" />
          <path d="M12 17h.01" />
        </svg>
      );
    case 'bus':
      return (
        <svg {...common}>
          <path d="M8 6v6" />
          <path d="M15 6v6" />
          <path d="M2 12h19.6" />
          <path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3" />
          <circle cx="7" cy="18" r="2" />
          <path d="M9 18h5" />
          <circle cx="16" cy="18" r="2" />
        </svg>
      );
    case 'rain':
      return (
        <svg {...common}>
          <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" />
          <path d="M16 14v6" />
          <path d="M8 14v6" />
          <path d="M12 16v6" />
        </svg>
      );
    case 'refresh':
      return (
        <svg {...common}>
          <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
          <path d="M21 3v5h-5" />
          <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
          <path d="M8 16H3v5" />
        </svg>
      );
    case 'check':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="10" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
    case 'clock':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      );
    case 'sparkles':
      return (
        <svg {...common}>
          <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
        </svg>
      );
    case 'star':
      return (
        <svg {...common} fill="currentColor">
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </svg>
      );
    case 'user':
      return (
        <svg {...common}>
          <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </svg>
      );
    case 'chevronRight':
      return (
        <svg {...common}>
          <path d="m9 18 6-6-6-6" />
        </svg>
      );
  }
};

export const StatusBadge: React.FC<{
  label: string;
  tone?: 'emerald' | 'amber' | 'rose' | 'slate' | 'sky';
  pulse?: boolean;
}> = ({ label, tone = 'slate', pulse = false }) => {
  const styles: Record<string, string> = {
    emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200 ring-emerald-500/10',
    amber: 'bg-amber-50 text-amber-800 border-amber-200 ring-amber-500/10',
    rose: 'bg-rose-50 text-rose-800 border-rose-200 ring-rose-500/10',
    sky: 'bg-sky-50 text-sky-800 border-sky-200 ring-sky-500/10',
    slate: 'bg-slate-100 text-slate-700 border-slate-200 ring-slate-500/10',
  };
  const dotStyles: Record<string, string> = {
    emerald: 'bg-emerald-500',
    amber: 'bg-amber-500',
    rose: 'bg-rose-500',
    sky: 'bg-sky-500',
    slate: 'bg-slate-400',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-wide border ring-1 ring-inset ${styles[tone]}`}
    >
      {pulse && (
        <span className="relative flex h-2 w-2">
          <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${dotStyles[tone]}`} />
          <span className={`relative inline-flex rounded-full h-2 w-2 ${dotStyles[tone]}`} />
        </span>
      )}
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
        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100/90 text-amber-950 border border-amber-300 shadow-sm"
      >
        <span className="h-2 w-2 rounded-full bg-amber-600" />
        SIMULATION {modelName ? `· ${modelName}` : ''}
      </span>
    );
  }
  return (
    <span
      data-testid="ai-mode-badge"
      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100/90 text-emerald-950 border border-emerald-300 shadow-sm"
    >
      <Icon name="sparkles" className="w-3.5 h-3.5 text-emerald-700" />
      GEMINI LIVE {modelName ? `· ${modelName}` : ''}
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
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void QRCode.toDataURL(ticket.qrPayload, {
      width: 220,
      margin: 1,
      color: { dark: '#0B3B36', light: '#FFFFFF' },
    })
      .then(setSvgDataUrl)
      .catch(() => undefined);
  }, [ticket.qrPayload]);

  const tone =
    ticket.status === 'ACTIVE' ? 'emerald' : ticket.status === 'USED' ? 'sky' : 'rose';

  const copyToken = () => {
    void navigator.clipboard?.writeText(ticket.qrPayload);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      data-testid="qr-ticket-card"
      className="bg-white rounded-3xl border border-slate-200/80 shadow-xl shadow-emerald-950/10 overflow-hidden max-w-md w-full"
    >
      {/* Ticket Header */}
      <div className="bg-gradient-to-br from-[#0B3B36] via-[#0F524B] to-[#0D9488] text-white px-6 py-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-emerald-200 text-[11px] font-bold uppercase tracking-widest">
            <Icon name="qr" className="w-3.5 h-3.5" />
            <span>Digital Boarding Pass</span>
          </div>
          <StatusBadge label={ticket.status} tone={tone} pulse={ticket.status === 'ACTIVE'} />
        </div>
        <h3 className="text-lg font-bold leading-snug mt-2 tracking-tight">
          {tourTitle ?? 'Confirmed Kerala Excursion'}
        </h3>
      </div>

      {/* Perforated Divider */}
      <div className="relative bg-white px-6 pt-5 pb-2">
        <div className="absolute -left-3 -top-3 w-6 h-6 rounded-full bg-[#FAF8F5] border border-slate-200/80" />
        <div className="absolute -right-3 -top-3 w-6 h-6 rounded-full bg-[#FAF8F5] border border-slate-200/80" />
        <div className="border-t-2 border-dashed border-slate-200 -mt-5 mb-5" />

        <div className="flex flex-col items-center gap-4">
          <div className="p-3.5 rounded-2xl bg-gradient-to-b from-stone-50 to-white border border-slate-200 shadow-inner">
            {svgDataUrl ? (
              <img src={svgDataUrl} alt="Boarding QR Code" className="w-44 h-44 rounded-lg" />
            ) : (
              <div className="w-44 h-44 flex items-center justify-center text-xs text-slate-400">
                Generating QR...
              </div>
            )}
          </div>

          <div className="w-full grid grid-cols-2 gap-3 bg-stone-50 rounded-2xl p-4 border border-slate-200/70 text-xs">
            <div>
              <p className="text-slate-400 uppercase tracking-wider text-[10px] font-semibold">Pickup Point</p>
              <p className="font-semibold text-slate-900 mt-0.5 leading-snug">
                {pickupPointName ?? 'Verified Jetty'}
              </p>
            </div>
            <div>
              <p className="text-slate-400 uppercase tracking-wider text-[10px] font-semibold">Departure</p>
              <p className="font-semibold text-slate-900 mt-0.5">
                {startsAt ? new Date(startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Today'}
              </p>
            </div>
            <div>
              <p className="text-slate-400 uppercase tracking-wider text-[10px] font-semibold">Guests</p>
              <p className="font-semibold text-slate-900 mt-0.5">{seats ?? 1} seat(s)</p>
            </div>
            <div>
              <p className="text-slate-400 uppercase tracking-wider text-[10px] font-semibold">Pass Expiry</p>
              <p className="font-semibold text-slate-900 mt-0.5">
                {new Date(ticket.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>
          </div>

          <div className="w-full rounded-xl bg-slate-900 text-slate-300 p-3 text-[11px] font-mono">
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-sans text-[10px] font-semibold uppercase tracking-wider text-emerald-400 flex items-center gap-1">
                <Icon name="shield" className="w-3 h-3" />
                HMAC-SHA256 Signed · Zero PII
              </span>
              <button
                type="button"
                onClick={copyToken}
                className="font-sans text-[11px] font-semibold text-white bg-white/10 hover:bg-white/20 px-2 py-0.5 rounded-md transition"
              >
                {copied ? 'Copied!' : 'Copy token'}
              </button>
            </div>
            <p className="break-all text-[10px] text-slate-400 leading-relaxed">{ticket.qrPayload}</p>
          </div>
        </div>
      </div>

      {onTrackPickup && (
        <div className="px-6 pb-6 pt-3">
          <button
            type="button"
            onClick={onTrackPickup}
            className="w-full py-3 px-4 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm shadow-md shadow-emerald-900/15 flex items-center justify-center gap-2 transition"
          >
            <Icon name="bus" className="w-4 h-4" />
            Track Live Pickup Map
            <Icon name="chevronRight" className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};

export const EmptyState: React.FC<{ title: string; subtitle: string; action?: React.ReactNode }> = ({
  title,
  subtitle,
  action,
}) => (
  <div className="rounded-3xl border border-dashed border-slate-300 bg-white/80 p-10 text-center flex flex-col items-center">
    <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mb-3">
      <Icon name="compass" className="w-6 h-6" />
    </div>
    <p className="text-base font-bold text-slate-900">{title}</p>
    <p className="text-sm text-slate-500 mt-1 max-w-md">{subtitle}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const LoadingCard: React.FC<{ label?: string }> = ({ label = 'Loading live Kerala experiences...' }) => (
  <div className="rounded-3xl border border-slate-200/80 bg-white p-10 text-center shadow-sm">
    <div className="inline-flex items-center gap-3 text-sm font-medium text-slate-600">
      <span className="w-4 h-4 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin" />
      <span>{label}</span>
    </div>
  </div>
);
