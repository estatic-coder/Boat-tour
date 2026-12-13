import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type {
  DepartureSummary,
  LanguageCode,
  PickupSnapshot,
  QrTicketDto,
  TourSummary,
} from '@excursions/shared-types';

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
    | 'bell'
    | 'camera'
    | 'wifiOff'
    | 'chevronRight'
    | 'sun'
    | 'moon'
    | 'share'
    | 'sliders'
    | 'bolt';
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
    case 'bell':
      return (
        <svg {...common}>
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
      );
    case 'camera':
      return (
        <svg {...common}>
          <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
          <circle cx="12" cy="13" r="3" />
        </svg>
      );
    case 'wifiOff':
      return (
        <svg {...common}>
          <path d="M12 20h.01" />
          <path d="M8.5 16.429a5 5 0 0 1 7 0" />
          <path d="M5 12.859a10 10 0 0 1 5.17-2.69" />
          <path d="M19 12.859a10 10 0 0 0-2.007-1.523" />
          <path d="M2 8.82a15 15 0 0 1 4.177-2.643" />
          <path d="M22 8.82a15 15 0 0 0-11.288-3.764" />
          <path d="m2 2 20 20" />
        </svg>
      );
    case 'chevronRight':
      return (
        <svg {...common}>
          <path d="m9 18 6-6-6-6" />
        </svg>
      );
    case 'sun':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </svg>
      );
    case 'moon':
      return (
        <svg {...common}>
          <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
        </svg>
      );
    case 'share':
      return (
        <svg {...common}>
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
          <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
        </svg>
      );
    case 'sliders':
      return (
        <svg {...common}>
          <line x1="4" y1="21" x2="4" y2="14" />
          <line x1="4" y1="10" x2="4" y2="3" />
          <line x1="12" y1="21" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12" y2="3" />
          <line x1="20" y1="21" x2="20" y2="16" />
          <line x1="20" y1="12" x2="20" y2="3" />
          <line x1="1" y1="14" x2="7" y2="14" />
          <line x1="9" y1="8" x2="15" y2="8" />
          <line x1="17" y1="16" x2="23" y2="16" />
        </svg>
      );
    case 'bolt':
      return (
        <svg {...common}>
          <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
        </svg>
      );
  }
};

export const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost' | 'accent';
    size?: 'sm' | 'md' | 'lg';
    loading?: boolean;
  }
> = ({ variant = 'primary', size = 'md', loading = false, disabled, className = '', children, ...rest }) => {
  const base =
    'inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 font-bold rounded-2xl ch-ease focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-base)] focus-visible:ring-[var(--accent)] disabled:opacity-50 disabled:cursor-not-allowed';
  const variants: Record<string, string> = {
    primary: 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] ch-glow-pulse',
    secondary: 'ch-glass hover:border-[var(--border-strong)] text-[var(--text-primary)]',
    outline:
      'border border-[var(--border-strong)] bg-[var(--bg-raised)] hover:bg-[var(--bg-glass)] text-[var(--text-primary)]',
    danger: 'bg-[var(--risk)] hover:opacity-90 text-[var(--accent-ink)]',
    ghost: 'bg-transparent hover:bg-[var(--bg-glass)] text-[var(--text-primary)]',
    accent: 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] shadow-[var(--shadow-glow)]',
  };
  const sizes: Record<string, string> = {
    sm: 'px-3.5 py-2 min-h-[44px] text-xs',
    md: 'px-4 py-2.5 min-h-[44px] text-sm',
    lg: 'px-5 py-3.5 min-h-[48px] text-sm',
  };
  return (
    <button
      type={rest.type ?? 'button'}
      disabled={disabled || loading}
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      {...rest}
    >
      {loading && (
        <span className="w-3.5 h-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" />
      )}
      {children}
    </button>
  );
};

export const Card: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className = '', children, ...rest }) => (
  <div
    {...rest}
    className={`rounded-3xl ch-glass shadow-[var(--shadow-glass)] ${className}`}
  >
    {children}
  </div>
);

export const StatusChip: React.FC<{
  label: string;
  tone?: 'emerald' | 'amber' | 'rose' | 'slate' | 'sky';
  pulse?: boolean;
}> = ({ label, tone = 'slate', pulse = false }) => {
  const styles: Record<string, string> = {
    emerald: 'bg-[var(--go-surface)] text-[var(--go)] border-[var(--go-border)]',
    amber: 'bg-[var(--watch-surface)] text-[var(--watch)] border-[var(--watch-border)]',
    rose: 'bg-[var(--risk-surface)] text-[var(--risk)] border-[var(--risk-border)]',
    sky: 'bg-[var(--info-surface)] text-[var(--info)] border-[var(--info-border)]',
    slate: 'bg-[var(--bg-glass)] text-[var(--text-secondary)] border-[var(--border-soft)]',
  };
  const dotStyles: Record<string, string> = {
    emerald: 'bg-[var(--go)]',
    amber: 'bg-[var(--watch)]',
    rose: 'bg-[var(--risk)]',
    sky: 'bg-[var(--info)]',
    slate: 'bg-[var(--text-muted)]',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-wide border ${styles[tone]}`}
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

export const HealthChip: React.FC<{
  score: number;
  verdict?: 'GO' | 'WATCH' | 'AT_RISK' | 'RISK';
  compact?: boolean;
}> = ({ score, verdict, compact = false }) => {
  const computed = verdict ?? (score <= 35 ? 'GO' : score <= 69 ? 'WATCH' : 'AT_RISK');
  const tone = computed === 'GO' ? 'emerald' : computed === 'WATCH' ? 'amber' : 'rose';
  const label = compact
    ? `${computed === 'GO' ? 'GO' : computed === 'WATCH' ? 'WATCH' : 'AT RISK'} · ${score}`
    : `${computed === 'GO' ? 'Good Go' : computed === 'WATCH' ? 'Watch' : 'High Risk'} · ${score}/100`;
  return <StatusChip label={label} tone={tone} pulse={computed !== 'GO'} />;
};

export const StatusBadge = StatusChip;

export const SeatBadge: React.FC<{ seatsRemaining: number; status?: string }> = ({ seatsRemaining, status }) => {
  if (status === 'CANCELLED') {
    return <StatusChip label="Cancelled" tone="rose" />;
  }
  if (seatsRemaining <= 0) {
    return <StatusChip label="Sold out" tone="rose" />;
  }
  if (seatsRemaining <= 3) {
    return <StatusChip label={`${seatsRemaining} seats left`} tone="amber" pulse />;
  }
  return <StatusChip label={`${seatsRemaining} seats left`} tone="emerald" />;
};

export const SimulationBadge: React.FC<{ mode: 'GEMINI' | 'SIMULATION'; modelName?: string; label?: string }> = ({
  mode,
  modelName,
  label,
}) => {
  if (mode === 'SIMULATION') {
    return (
      <span
        data-testid="ai-mode-badge"
        className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 px-3 py-1 rounded-full text-xs font-bold bg-[var(--watch-surface)] text-[var(--watch)] border border-[var(--watch-border)]"
      >
        <span className="h-2 w-2 rounded-full bg-[var(--watch)]" />
        {label ?? `SIMULATION${modelName ? ` · ${modelName}` : ''}`}
      </span>
    );
  }
  return (
    <span
      data-testid="ai-mode-badge"
      className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 px-3 py-1 rounded-full text-xs font-bold bg-[var(--go-surface)] text-[var(--go)] border border-[var(--go-border)]"
    >
      <Icon name="sparkles" className="w-3.5 h-3.5" />
      GEMINI LIVE {modelName ? `· ${modelName}` : ''}
    </span>
  );
};

export const StatusStepper: React.FC<{
  steps: Array<{ key: string; label: string; caption?: string }>;
  activeKey: string;
}> = ({ steps, activeKey }) => {
  const activeIdx = Math.max(0, steps.findIndex((s) => s.key === activeKey));
  return (
    <ol className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between" aria-label="Progress steps">
      {steps.map((step, idx) => {
        const done = idx < activeIdx;
        const current = idx === activeIdx;
        return (
          <li key={step.key} className="flex items-center gap-2.5 flex-1">
            <span
              className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 border ch-ease ${
                current
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] ring-4 ring-[var(--glow)]'
                  : done
                    ? 'bg-[var(--go-surface)] text-[var(--go)] border-[var(--go-border)]'
                    : 'bg-[var(--bg-raised)] text-[var(--text-muted)] border-[var(--border-strong)]'
              }`}
            >
              {done ? '✓' : idx + 1}
            </span>
            <div>
              <p className={`text-xs font-bold ${current || done ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}`}>
                {step.label}
              </p>
              {step.caption && <p className="text-[11px] text-[var(--text-muted)]">{step.caption}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
};

export const Stepper = StatusStepper;

export const Modal: React.FC<{
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ open, title, subtitle, onClose, children }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[var(--bg-raised)] border border-[var(--border-strong)] rounded-t-3xl sm:rounded-3xl max-w-lg w-full p-6 shadow-[var(--shadow-glass)] space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">{title}</h2>
            {subtitle && <p className="text-xs text-[var(--text-secondary)] mt-0.5">{subtitle}</p>}
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close modal">
            Close
          </Button>
        </div>
        {children}
      </div>
    </div>
  );
};

export interface ToastItem {
  id: string;
  title: string;
  body?: string;
  tone?: 'info' | 'warning' | 'success' | 'error';
}

export const Toast: React.FC<{ item: ToastItem; onDismiss: (id: string) => void }> = ({ item, onDismiss }) => {
  const toneStyles: Record<string, string> = {
    info: 'ch-glass-strong text-[var(--info)] border-[var(--info-border)]',
    success: 'ch-glass-strong text-[var(--go)] border-[var(--go-border)]',
    warning: 'ch-glass-strong text-[var(--watch)] border-[var(--watch-border)]',
    error: 'ch-glass-strong text-[var(--risk)] border-[var(--risk-border)]',
  };
  return (
    <div
      role="status"
      className={`rounded-2xl border px-4 py-3 shadow-[var(--shadow-glass)] flex items-start justify-between gap-3 max-w-sm ${
        toneStyles[item.tone ?? 'info']
      }`}
    >
      <div>
        <p className="text-xs font-extrabold">{item.title}</p>
        {item.body && <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">{item.body}</p>}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        className="text-[11px] font-bold text-[var(--text-muted)] hover:text-[var(--text-primary)]"
      >
        ✕
      </button>
    </div>
  );
};

export const ToastStack: React.FC<{ items: ToastItem[]; onDismiss: (id: string) => void }> = ({
  items,
  onDismiss,
}) => {
  if (items.length === 0) return null;
  return (
    <div className="fixed bottom-20 max-md:left-4 right-4 md:bottom-auto md:top-20 z-50 flex flex-col items-end gap-2">
      {items.map((item) => (
        <Toast key={item.id} item={item} onDismiss={onDismiss} />
      ))}
    </div>
  );
};

export const Skeleton: React.FC<{ className?: string }> = ({ className = 'h-32 w-full' }) => (
  <div className={`rounded-3xl ch-shimmer border border-[var(--border-soft)] ${className}`} aria-hidden="true" />
);

export const BottomSheet: React.FC<{
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ open, title, subtitle, onClose, children }) => {
  const [snap, setSnap] = useState<'half' | 'expanded'>('half');
  const [dragOffset, setDragOffset] = useState(0);
  const dragStartY = React.useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setSnap('half');
    setDragOffset(0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{ transform: dragOffset > 0 ? `translateY(${dragOffset}px)` : undefined }}
        className={`w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[var(--bg-raised)] border border-[var(--border-strong)] shadow-[var(--shadow-glass)] ch-ease overflow-hidden flex flex-col ${
          snap === 'expanded' ? 'max-h-[92vh]' : 'max-h-[76vh]'
        }`}
      >
        <div
          className="px-5 pt-2.5 pb-3 border-b border-[var(--border-soft)] ch-glass cursor-grab active:cursor-grabbing select-none"
          onPointerDown={(e) => {
            dragStartY.current = e.clientY;
          }}
          onPointerMove={(e) => {
            if (dragStartY.current === null) return;
            const delta = e.clientY - dragStartY.current;
            if (delta > 0) setDragOffset(Math.min(delta, 160));
          }}
          onPointerUp={() => {
            if (dragOffset > 90) {
              onClose();
            } else if (dragOffset > 0) {
              setDragOffset(0);
            }
            dragStartY.current = null;
          }}
        >
          <div className="mx-auto w-11 h-1.5 rounded-full bg-[var(--border-strong)] mb-2.5" aria-hidden="true" />
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">{title}</h2>
              {subtitle && <p className="text-xs text-[var(--text-muted)]">{subtitle}</p>}
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSnap((s) => (s === 'half' ? 'expanded' : 'half'))}
                aria-label={snap === 'half' ? 'Expand sheet' : 'Collapse sheet'}
              >
                {snap === 'half' ? 'Expand' : 'Compact'}
              </Button>
              <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close sheet">
                Done
              </Button>
            </div>
          </div>
        </div>
        <div className="p-5 overflow-y-auto space-y-4">{children}</div>
      </div>
    </div>
  );
};

export const LanguagePicker: React.FC<{
  value: LanguageCode | '';
  onChange: (lang: LanguageCode | '') => void;
  includeAll?: boolean;
  compact?: boolean;
}> = ({ value, onChange, includeAll = true, compact = false }) => {
  const options: Array<{ key: LanguageCode | ''; label: string; shortLabel: string }> = [
    ...(includeAll ? [{ key: '' as const, label: 'All Languages', shortLabel: 'Any' }] : []),
    { key: 'en', label: 'English', shortLabel: 'EN' },
    { key: 'ml', label: 'മലയാളം', shortLabel: 'ML' },
    { key: 'hi', label: 'हिन्दी', shortLabel: 'HI' },
    { key: 'fr', label: 'Français', shortLabel: 'FR' },
  ];
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Language filter">
      {options.map((o) => (
        <button
          key={o.key || 'all'}
          type="button"
          onClick={() => onChange(o.key)}
          className={`px-3.5 py-2 min-h-[44px] rounded-2xl text-xs font-bold leading-relaxed ch-ease focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
            value === o.key
              ? 'bg-[var(--accent)] text-[var(--accent-ink)] shadow-[var(--shadow-glow)]'
              : 'ch-glass text-[var(--text-primary)] hover:border-[var(--border-strong)]'
          }`}
        >
          {compact ? o.shortLabel : o.label}
        </button>
      ))}
    </div>
  );
};

export const TourCard: React.FC<{
  tour: TourSummary;
  healthScore?: number;
  healthVerdict?: 'GO' | 'WATCH' | 'AT_RISK' | 'RISK';
  onInspectReviews?: (tourId: string) => void;
  onOpenPickup?: (departureId: string) => void;
  onBookDeparture?: (tour: TourSummary, dep: DepartureSummary) => void;
  onJoinWaitlist?: (tour: TourSummary, dep: DepartureSummary) => void;
}> = ({ tour, healthScore, healthVerdict, onInspectReviews, onOpenPickup, onBookDeparture, onJoinWaitlist }) => {
  const [imgBroken, setImgBroken] = useState(false);
  const fallbackIcon = tour.category === 'BOAT' ? 'boat' : tour.category === 'HIKE' ? 'mountain' : 'walk';

  const totalCapacity = Math.max(
    1,
    tour.departures.reduce((sum, d) => sum + (d.capacity || 10), 0),
  );
  const totalSeatsLeft = tour.departures.reduce((sum, d) => sum + (d.status === 'CANCELLED' ? 0 : d.seatsRemaining), 0);
  const fillPct = Math.min(100, Math.round((totalSeatsLeft / totalCapacity) * 100));

  return (
    <article
      data-testid={`tour-card-${tour.slug}`}
      className="group rounded-3xl ch-glass shadow-[var(--shadow-glass)] hover:border-[var(--accent)] hover:shadow-[var(--shadow-glow)] hover:-translate-y-0.5 ch-ease overflow-hidden flex flex-col"
    >
      <div
        style={{ viewTransitionName: `tour-hero-${tour.slug}`, background: 'var(--ember-gradient)' }}
        className="relative h-52 overflow-hidden"
      >
        {tour.coverPhotoUrl && !imgBroken ? (
          <img
            src={tour.coverPhotoUrl}
            alt={tour.title}
            loading="lazy"
            onError={() => setImgBroken(true)}
            className="w-full h-full object-cover group-hover:scale-105 ch-ease"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center opacity-35 text-[var(--accent-ink)]">
            <Icon name={fallbackIcon} className="w-24 h-24" />
          </div>
        )}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(11,8,7,0.72) 0%, rgba(11,8,7,0.22) 38%, rgba(11,8,7,0.92) 100%)',
          }}
        />
        <div className="absolute top-3.5 left-3.5 flex flex-wrap gap-2">
          <span className="px-2.5 py-1 rounded-full ch-glass-strong text-[11px] font-bold text-[var(--text-primary)]">
            {tour.category.replace('_', ' ')}
          </span>
          {typeof healthScore === 'number' && (
            <HealthChip score={healthScore} verdict={healthVerdict} compact />
          )}
        </div>
        <div className="absolute top-3.5 right-3.5">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full ch-glass-strong text-[11px] font-bold text-[var(--watch)]">
            <Icon name="star" className="w-3 h-3" />
            {tour.avgRating}
          </span>
        </div>
        <div className="absolute bottom-3.5 left-4 right-4 text-[var(--text-primary)]">
          <p className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1">
            <Icon name="pin" className="w-3 h-3 text-[var(--accent-hover)]" />
            {tour.locationName}
          </p>
          <h3 className="font-display text-xl font-bold leading-snug mt-0.5 line-clamp-2">{tour.title}</h3>
        </div>
      </div>

      <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
        <div className="space-y-2.5">
          <p className="text-xs text-[var(--text-secondary)] line-clamp-2 leading-relaxed">{tour.description}</p>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-semibold">
              <span className="text-[var(--text-muted)]">Today&apos;s seat availability</span>
              <span className={totalSeatsLeft <= 3 ? 'text-[var(--risk)] font-bold' : 'text-[var(--go)] font-bold'}>
                {totalSeatsLeft} seat(s) left
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[var(--bg-raised)] border border-[var(--border-soft)] overflow-hidden">
              <div
                className={`h-full rounded-full ch-ease ${totalSeatsLeft <= 3 ? 'bg-[var(--risk)]' : 'bg-[var(--accent)]'}`}
                style={{ width: `${Math.max(8, fillPct)}%` }}
              />
            </div>
          </div>

          <div className="flex items-center justify-between text-xs pt-1 gap-2">
            <span className="inline-flex items-center gap-1 text-[var(--text-muted)] font-medium min-w-0 truncate">
              <Icon name="clock" className="w-3.5 h-3.5 text-[var(--accent-hover)] shrink-0" />
              <span className="truncate">
                {tour.durationMins} mins · {tour.pickupPointName}
              </span>
            </span>
            {onInspectReviews && (
              <button
                type="button"
                onClick={() => onInspectReviews(tour.id)}
                className="min-h-[44px] px-2 text-[var(--accent-hover)] font-bold hover:underline shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-xl"
              >
                Details &amp; 48h Weather
              </button>
            )}
          </div>
        </div>

        <div className="space-y-2.5 border-t border-[var(--border-soft)] pt-4">
          <div className="flex items-baseline justify-between">
            <div>
              <span className="font-display text-2xl font-bold text-[var(--text-primary)]">₹{tour.priceInr}</span>
              <span className="text-xs text-[var(--text-muted)] ml-1">/ guest</span>
            </div>
            <span className="text-[11px] font-mono text-[var(--text-muted)] uppercase tracking-wider">
              {tour.departures.length} departure(s)
            </span>
          </div>

          <div className="space-y-2">
            {tour.departures.map((dep) => (
              <div
                key={dep.id}
                className="rounded-2xl bg-[var(--bg-raised)] border border-[var(--border-soft)] p-3 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-[var(--text-primary)]">
                      {new Date(dep.startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[var(--bg-glass)] border border-[var(--border-soft)] text-[10px] font-bold text-[var(--text-secondary)]">
                      {dep.language.toUpperCase()}
                    </span>
                    <SeatBadge seatsRemaining={dep.seatsRemaining} status={dep.status} />
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] truncate">Guide: {dep.guideName}</p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {onOpenPickup && (
                    <button
                      type="button"
                      onClick={() => onOpenPickup(dep.id)}
                      aria-label={`Open live pickup map for ${tour.title}`}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[var(--border-strong)] ch-glass hover:border-[var(--accent)] text-[var(--text-primary)] ch-ease focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                    >
                      <Icon name="bus" className="w-4 h-4" />
                    </button>
                  )}
                  {onBookDeparture && (
                    dep.seatsRemaining <= 0 && dep.status !== 'CANCELLED' && onJoinWaitlist ? (
                      <Button size="sm" variant="accent" onClick={() => onJoinWaitlist(tour, dep)}>
                        Join Waitlist
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        disabled={dep.status === 'CANCELLED' || dep.seatsRemaining <= 0}
                        onClick={() => onBookDeparture(tour, dep)}
                      >
                        {dep.status === 'CANCELLED' ? 'Cancelled' : dep.seatsRemaining <= 0 ? 'Sold out' : 'Book'}
                      </Button>
                    )
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </article>
  );
};

export const BoardingPassTicket: React.FC<{
  ticket: QrTicketDto;
  tourTitle?: string;
  startsAt?: string;
  pickupPointName?: string;
  seats?: number;
  onTrackPickup?: () => void;
  onSharePickup?: () => void;
}> = ({ ticket, tourTitle, startsAt, pickupPointName, seats, onTrackPickup, onSharePickup }) => {
  const [svgDataUrl, setSvgDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [brighten, setBrighten] = useState(true);

  useEffect(() => {
    void QRCode.toDataURL(ticket.qrPayload, {
      width: 240,
      margin: 1,
      color: { dark: '#1A0D06', light: '#FFFFFF' },
    })
      .then(setSvgDataUrl)
      .catch(() => undefined);
  }, [ticket.qrPayload]);

  const tone = ticket.status === 'ACTIVE' ? 'emerald' : ticket.status === 'USED' ? 'sky' : 'rose';
  const copyToken = () => {
    void navigator.clipboard?.writeText(ticket.qrPayload);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      data-testid="qr-ticket-card"
      className="ch-ticket-drop ch-glass rounded-3xl shadow-[var(--shadow-glass)] overflow-hidden max-w-md w-full"
    >
      <div className="px-6 py-5 bg-[var(--bg-raised)] border-b border-[var(--border-soft)]" style={{ backgroundImage: 'var(--ember-radial)' }}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[var(--accent-hover)] text-[11px] font-bold uppercase tracking-widest">
            <Icon name="qr" className="w-3.5 h-3.5" />
            <span>Boarding Pass · Offline Ready</span>
          </div>
          <StatusChip label={ticket.status} tone={tone} pulse={ticket.status === 'ACTIVE'} />
        </div>
        <h3 className="font-display text-xl font-bold leading-snug mt-2 tracking-tight text-[var(--text-primary)]">
          {tourTitle ?? 'Confirmed Kerala Excursion'}
        </h3>
      </div>

      <div className="relative bg-[var(--bg-raised)] px-6 pt-5 pb-2">
        <div className="absolute -left-3 -top-3 w-6 h-6 rounded-full bg-[var(--bg-base)] border border-[var(--border-soft)]" />
        <div className="absolute -right-3 -top-3 w-6 h-6 rounded-full bg-[var(--bg-base)] border border-[var(--border-soft)]" />
        <div className="border-t-2 border-dashed border-[var(--accent)]/60 -mt-5 mb-5" />

        <div className="flex flex-col items-center gap-4">
          <div
            className={`p-4 rounded-2xl border ch-ease bg-white ${
              brighten
                ? 'border-[var(--accent)] ring-4 ring-[var(--glow)] brightness-110 contrast-125 shadow-[var(--shadow-glow)]'
                : 'border-[var(--border-strong)]'
            }`}
          >
            {svgDataUrl ? (
              <img src={svgDataUrl} alt="Boarding QR Code" className="w-48 h-48 rounded-lg" />
            ) : (
              <div className="w-48 h-48 flex items-center justify-center text-xs text-[var(--accent-ink)]">
                Generating QR...
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-pressed={brighten}
              onClick={() => setBrighten((b) => !b)}
              className="min-h-[44px] px-3.5 py-2 rounded-2xl ch-glass text-[var(--text-primary)] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Icon name="sun" className="w-3.5 h-3.5 text-[var(--watch)]" />
              {brighten ? 'Screen Boosted for Scanner' : 'Brighten Pass for Scanner'}
            </button>
          </div>

          <div className="w-full grid grid-cols-2 gap-3 ch-glass rounded-2xl p-4 text-xs">
            <div>
              <p className="text-[var(--text-muted)] uppercase tracking-wider text-[10px] font-bold">Pickup Point</p>
              <p className="font-semibold text-[var(--text-primary)] mt-0.5 leading-snug">
                {pickupPointName ?? 'Verified Jetty'}
              </p>
            </div>
            <div>
              <p className="text-[var(--text-muted)] uppercase tracking-wider text-[10px] font-bold">Departure</p>
              <p className="font-semibold text-[var(--text-primary)] mt-0.5">
                {startsAt ? new Date(startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Today'}
              </p>
            </div>
            <div>
              <p className="text-[var(--text-muted)] uppercase tracking-wider text-[10px] font-bold">Guests</p>
              <p className="font-semibold text-[var(--text-primary)] mt-0.5">{seats ?? 1} seat(s)</p>
            </div>
            <div>
              <p className="text-[var(--text-muted)] uppercase tracking-wider text-[10px] font-bold">Pass Expiry</p>
              <p className="font-semibold text-[var(--text-primary)] mt-0.5">
                {new Date(ticket.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>
          </div>

          <div className="w-full rounded-xl bg-[var(--bg-base)] border border-[var(--border-soft)] text-[var(--text-secondary)] p-3 text-[11px] font-mono">
            <div className="flex items-center justify-between mb-1.5 gap-2">
              <span className="font-sans text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-hover)] flex items-center gap-1">
                <Icon name="shield" className="w-3 h-3" />
                Signed QR · Zero PII
              </span>
              <button
                type="button"
                onClick={copyToken}
                className="font-sans text-[11px] font-semibold text-[var(--text-primary)] ch-glass hover:border-[var(--border-strong)] px-3 py-1.5 rounded-lg ch-ease"
              >
                {copied ? 'Copied!' : 'Copy token'}
              </button>
            </div>
            <p className="break-all text-[10px] text-[var(--text-muted)] leading-relaxed">{ticket.qrPayload}</p>
          </div>
        </div>
      </div>

      {(onTrackPickup || onSharePickup) && (
        <div className="px-6 pb-6 pt-3 bg-[var(--bg-raised)] flex flex-col sm:flex-row gap-2.5">
          {onTrackPickup && (
            <Button className="w-full" onClick={onTrackPickup}>
              <Icon name="bus" className="w-4 h-4" />
              Open live pickup
              <Icon name="chevronRight" className="w-4 h-4" />
            </Button>
          )}
          {onSharePickup && (
            <Button variant="outline" className="w-full sm:w-auto" onClick={onSharePickup}>
              <Icon name="share" className="w-4 h-4" />
              Share pickup
            </Button>
          )}
        </div>
      )}
    </div>
  );
};

export const QRTicket = BoardingPassTicket;
export const QrTicketCard = BoardingPassTicket;

export const WeatherSkyCard: React.FC<{
  scenario?: 'CLEAR' | 'RAIN' | 'HIGH_WIND' | 'ROUGH_SEA';
  title: string;
  summary: string;
  healthScore?: number;
  outlook?: Array<{ timeLabel: string; condition: string; rainMm: number; score?: number }>;
}> = ({ scenario = 'CLEAR', title, summary, healthScore, outlook }) => {
  const accentTint =
    scenario === 'CLEAR'
      ? 'border-[var(--go-border)]'
      : scenario === 'RAIN'
        ? 'border-[var(--info-border)]'
        : scenario === 'HIGH_WIND'
          ? 'border-[var(--watch-border)]'
          : 'border-[var(--risk-border)]';
  return (
    <div
      className={`rounded-3xl bg-[var(--bg-raised)] border ${accentTint} p-5 space-y-4 shadow-[var(--shadow-glass)]`}
      style={{ backgroundImage: 'var(--ember-radial)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--accent-hover)]">Monsoon &amp; Backwater Outlook</p>
          <h3 className="font-display text-lg font-bold mt-0.5 text-[var(--text-primary)]">{title}</h3>
        </div>
        {typeof healthScore === 'number' && (
          <span className="px-3 py-1 rounded-full ch-glass-strong border border-[var(--border-strong)] text-[var(--text-primary)] text-xs font-extrabold">
            Health {healthScore}/100
          </span>
        )}
      </div>
      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{summary}</p>
      {outlook && outlook.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {outlook.map((slot) => (
            <div key={slot.timeLabel} className="shrink-0 rounded-2xl ch-glass px-3 py-2 text-xs min-w-[96px]">
              <p className="font-bold text-[var(--accent-hover)]">{slot.timeLabel}</p>
              <p className="text-[11px] text-[var(--text-primary)] mt-0.5">{slot.condition}</p>
              <p className="text-[10px] text-[var(--text-muted)] font-mono mt-0.5">{slot.rainMm} mm/h</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const RecoveryStat: React.FC<{ label: string; value: string; caption?: string; tone?: 'go' | 'accent' | 'primary' }> = ({
  label,
  value,
  caption,
  tone = 'go',
}) => {
  const accentBar =
    tone === 'go' ? 'bg-[var(--go)]' : tone === 'accent' ? 'bg-[var(--accent)]' : 'bg-[var(--info)]';
  return (
    <Card className="p-4 space-y-1.5">
      <div className={`w-8 h-1 rounded-full ${accentBar}`} />
      <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">{label}</p>
      <p className="font-display text-2xl font-bold text-[var(--text-primary)]">{value}</p>
      {caption && <p className="text-xs text-[var(--text-muted)]">{caption}</p>}
    </Card>
  );
};

export const DecisionReceipt: React.FC<{
  decisionId: string;
  agentMode: 'GEMINI' | 'SIMULATION';
  action: string;
  hash?: string;
  prevHash?: string;
  chainVerified?: boolean;
  rationale: string;
}> = ({ decisionId, agentMode, action, hash, prevHash, chainVerified, rationale }) => (
  <Card className="p-5 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Decision Receipt</p>
        <p className="font-mono text-xs font-bold text-[var(--text-primary)]">{decisionId}</p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <SimulationBadge mode={agentMode} />
        <StatusChip label={action} tone={action === 'EXECUTED' ? 'rose' : 'amber'} />
        {typeof chainVerified === 'boolean' && (
          <StatusChip label={chainVerified ? 'Hash Chain Verified' : 'Verification Pending'} tone={chainVerified ? 'emerald' : 'amber'} />
        )}
      </div>
    </div>
    <p className="text-xs text-[var(--text-secondary)] bg-[var(--bg-raised)] rounded-2xl p-3 border border-[var(--border-soft)]">
      {rationale}
    </p>
    {hash && (
      <div className="font-mono text-[10px] text-[var(--text-muted)] space-y-0.5 break-all">
        <p>hash: {hash}</p>
        {prevHash && <p>prev: {prevHash}</p>}
      </div>
    )}
  </Card>
);

export const MapFallback: React.FC<{
  snapshot: PickupSnapshot;
  routeCoords?: Array<[number, number]>;
  travelledCoords?: Array<[number, number]>;
  boatPos?: { lat: number; lng: number; bearingDeg?: number } | null;
  progressPct?: number;
  stops?: Array<{ id: string; label: string; lat: number; lng: number; completed?: boolean }>;
  reducedMotion?: boolean;
}> = ({ snapshot, routeCoords, travelledCoords, boatPos, progressPct, stops, reducedMotion = false }) => {
  const allPts: Array<[number, number]> =
    routeCoords && routeCoords.length >= 2
      ? routeCoords
      : snapshot.routeWaypoints.length >= 2
        ? snapshot.routeWaypoints.map((w) => [w.lng, w.lat] as [number, number])
        : [[snapshot.pickupPoint.lng - 0.006, snapshot.pickupPoint.lat - 0.005], [snapshot.pickupPoint.lng, snapshot.pickupPoint.lat]];

  const lons = allPts.map((p) => p[0]);
  const lats = allPts.map((p) => p[1]);
  if (boatPos) {
    lons.push(boatPos.lng);
    lats.push(boatPos.lat);
  }
  const minLng = Math.min(...lons) - 0.0015;
  const maxLng = Math.max(...lons) + 0.0015;
  const minLat = Math.min(...lats) - 0.0015;
  const maxLat = Math.max(...lats) + 0.0015;
  const spanLng = Math.max(0.001, maxLng - minLng);
  const spanLat = Math.max(0.001, maxLat - minLat);

  const project = (lng: number, lat: number) => ({
    x: 24 + ((lng - minLng) / spanLng) * 352,
    y: 196 - ((lat - minLat) / spanLat) * 172,
  });

  const fullPathStr = allPts
    .map((p, i) => {
      const pt = project(p[0], p[1]);
      return `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    })
    .join(' ');

  const travelledPts = travelledCoords && travelledCoords.length >= 2 ? travelledCoords : [allPts[0]];
  const travelledPathStr = travelledPts
    .map((p, i) => {
      const pt = project(p[0], p[1]);
      return `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    })
    .join(' ');

  const activeBoatPt = boatPos
    ? project(boatPos.lng, boatPos.lat)
    : snapshot.lastReportedLocation
      ? project(snapshot.lastReportedLocation.lng, snapshot.lastReportedLocation.lat)
      : project(allPts[0][0], allPts[0][1]);

  return (
    <div
      data-testid="pickup-fallback-card"
      className="rounded-3xl border-2 border-dashed border-[var(--watch-border)] ch-glass p-6 space-y-4 h-full"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
            Coordinate &amp; Waterway Fallback View
          </h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Map tiles unavailable — curved route SVG, coordinates &amp; live status remain active.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {typeof progressPct === 'number' && <StatusChip label={`${progressPct}% Complete`} tone="sky" />}
          <StatusChip label="MapFallback Active" tone="amber" />
        </div>
      </div>

      {/* Deep-water fallback route & copper boat replay (F10 offline tile parity) */}
      <div
        className="rounded-2xl overflow-hidden border border-[var(--water-foam)]/25 p-3"
        style={{ background: 'linear-gradient(135deg, var(--water-deep) 0%, var(--water-mid) 100%)' }}
      >
        <svg
          data-testid="map-fallback-svg"
          viewBox="0 0 400 220"
          role="img"
          aria-label="Fallback waterway route map"
          className="w-full h-48"
        >
          <path d={fullPathStr} fill="none" stroke="var(--water-foam)" strokeOpacity="0.38" strokeWidth="5" strokeDasharray="6 6" />
          <path d={travelledPathStr} fill="none" stroke="var(--accent)" strokeWidth="5" strokeLinecap="round" />
          {(stops ?? []).map((stop, idx) => {
            const p = project(stop.lng, stop.lat);
            return (
              <g key={stop.id} transform={`translate(${p.x.toFixed(1)}, ${p.y.toFixed(1)})`}>
                <circle
                  r="7"
                  fill={stop.completed ? 'var(--go)' : 'var(--bg-raised)'}
                  stroke="var(--water-foam)"
                  strokeWidth="2.5"
                />
                <text
                  x="0"
                  y="3"
                  textAnchor="middle"
                  fontSize="8"
                  fontWeight="bold"
                  fill={stop.completed ? 'var(--accent-ink)' : 'var(--text-primary)'}
                >
                  {stop.completed ? '✓' : idx + 1}
                </text>
              </g>
            );
          })}
          <g transform={`translate(${activeBoatPt.x.toFixed(1)}, ${activeBoatPt.y.toFixed(1)})`}>
            {!reducedMotion && <circle r="16" fill="var(--accent)" fillOpacity="0.28" className="ke-boat-ripple" />}
            <g transform={`rotate(${(boatPos?.bearingDeg ?? 45).toFixed(0)})`}>
              <path d="M0,-12 L7,6 L0,3 L-7,6 Z" fill="var(--accent)" stroke="var(--accent-ink)" strokeWidth="1.5" />
            </g>
          </g>
        </svg>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="rounded-2xl bg-[var(--go-surface)] border border-[var(--go-border)] p-3.5">
          <p className="font-bold text-[var(--go)] uppercase text-[10px]">Pickup Address &amp; Pin</p>
          <p className="font-bold text-[var(--text-primary)] mt-1">{snapshot.pickupPoint.label}</p>
          <p className="font-mono text-[var(--text-muted)] mt-0.5">
            {snapshot.pickupPoint.lat.toFixed(4)}, {snapshot.pickupPoint.lng.toFixed(4)}
          </p>
        </div>
        <div className="rounded-2xl bg-[var(--watch-surface)] border border-[var(--watch-border)] p-3.5">
          <p className="font-bold text-[var(--watch)] uppercase text-[10px]">Last Reported Position</p>
          {snapshot.lastReportedLocation ? (
            <>
              <p className="font-bold text-[var(--text-primary)] mt-1">
                {snapshot.lastReportedLocation.speedKmh} km/h · ETA {snapshot.etaMinutes ?? 0} min
              </p>
              <p className="font-mono text-[var(--text-muted)] mt-0.5">
                {snapshot.lastReportedLocation.lat.toFixed(4)}, {snapshot.lastReportedLocation.lng.toFixed(4)}
              </p>
            </>
          ) : (
            <p className="text-[var(--text-muted)] mt-1">Awaiting first GPS report</p>
          )}
        </div>
      </div>

      <ol className="space-y-2">
        {snapshot.routeWaypoints.map((wp, idx) => (
          <li
            key={wp.label}
            className="flex items-center justify-between rounded-2xl bg-[var(--bg-raised)] border border-[var(--border-soft)] px-4 py-2.5 text-xs"
          >
            <div className="flex items-center gap-2.5">
              <span className="w-6 h-6 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] font-bold flex items-center justify-center">
                {idx + 1}
              </span>
              <span className="font-semibold text-[var(--text-primary)]">{wp.label}</span>
            </div>
            <span className="font-mono text-[var(--text-muted)]">
              {wp.lat.toFixed(4)}, {wp.lng.toFixed(4)}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
};

export const EmptyState: React.FC<{ title: string; subtitle: string; action?: React.ReactNode }> = ({
  title,
  subtitle,
  action,
}) => (
  <div className="rounded-3xl border border-dashed border-[var(--border-strong)] ch-glass p-10 text-center flex flex-col items-center">
    <div className="w-12 h-12 rounded-2xl bg-[var(--watch-surface)] border border-[var(--watch-border)] text-[var(--accent-hover)] flex items-center justify-center mb-3">
      <Icon name="compass" className="w-6 h-6" />
    </div>
    <p className="font-display text-base font-bold text-[var(--text-primary)]">{title}</p>
    <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-md">{subtitle}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const ErrorState: React.FC<{
  title?: string;
  message: string;
  onRetry?: () => void;
}> = ({ title = 'Something went wrong', message, onRetry }) => (
  <div
    role="alert"
    className="rounded-3xl border-2 border-[var(--risk-border)] bg-[var(--risk-surface)] p-6 flex flex-wrap items-center justify-between gap-4"
  >
    <div className="flex items-start gap-3">
      <Icon name="alert" className="w-5 h-5 text-[var(--risk)] shrink-0 mt-0.5" />
      <div>
        <p className="text-sm font-extrabold text-[var(--risk)]">{title}</p>
        <p className="text-xs text-[var(--text-primary)] mt-0.5">{message}</p>
      </div>
    </div>
    {onRetry && (
      <Button variant="outline" size="sm" onClick={onRetry}>
        <Icon name="refresh" className="w-3.5 h-3.5" />
        Retry
      </Button>
    )}
  </div>
);

export const LoadingCard: React.FC<{ label?: string }> = ({ label = 'Loading live Kerala experiences...' }) => (
  <div className="space-y-4">
    <div className="rounded-3xl ch-glass p-6 text-center shadow-[var(--shadow-glass)]">
      <div className="inline-flex items-center gap-3 text-sm font-semibold text-[var(--text-primary)]">
        <span className="w-4 h-4 rounded-full border-2 border-[var(--accent)] border-t-transparent animate-spin" />
        <span>{label}</span>
      </div>
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <Skeleton className="h-72" />
      <Skeleton className="h-72" />
      <Skeleton className="h-72" />
    </div>
  </div>
);
