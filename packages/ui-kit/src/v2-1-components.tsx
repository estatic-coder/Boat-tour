import React, { useState } from 'react';
import type { LanguageCode } from '@excursions/shared-types';
import { Button, Card, Icon, SimulationBadge, StatusChip } from './components.js';

export type VoyagePhase = 'BOARDING' | 'CRUISING' | 'APPROACHING' | 'ARRIVED' | 'COMPLETED';

export const COUNTRY_DIAL_CODES = [
  { code: '+91', label: 'India (+91)' },
  { code: '+1', label: 'US / Canada (+1)' },
  { code: '+44', label: 'UK (+44)' },
  { code: '+33', label: 'France (+33)' },
  { code: '+65', label: 'Singapore (+65)' },
  { code: '+971', label: 'UAE (+971)' },
] as const;

export const VOICE_LANGUAGES: Array<{ code: LanguageCode; label: string; nativeLabel: string }> = [
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'ml', label: 'Malayalam', nativeLabel: 'മലയാളം' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { code: 'fr', label: 'French', nativeLabel: 'Français' },
];

/** Masks a phone number for zero-PII rendering, e.g. "+919876543210" -> "+91******3210". */
export function maskPhoneNumber(rawPhone: string | null | undefined): string {
  if (!rawPhone) return 'Not provided';
  const cleaned = rawPhone.replace(/\s+/g, '');
  if (cleaned.length <= 6) return '*****';
  const prefixMatch = cleaned.match(/^(\+(?:971|91|44|33|65|61|81|49|1)|\+\d{1,2})/);
  const prefix = prefixMatch ? prefixMatch[1] : cleaned.slice(0, 2);
  const last4 = cleaned.slice(-4);
  const maskCount = Math.max(4, Math.min(6, cleaned.length - prefix.length - 4));
  return `${prefix}${'*'.repeat(maskCount)}${last4}`;
}

/** Validates optional country-code + local digits into canonical E.164 format. */
export function validateE164Phone(
  countryCode: string,
  nationalDigits: string,
): { valid: boolean; e164: string | null; error: string | null } {
  const digits = nationalDigits.replace(/[^\d]/g, '');
  if (!digits) {
    return { valid: true, e164: null, error: null };
  }
  const combined = `${countryCode}${digits}`;
  if (!/^\+[1-9]\d{6,14}$/.test(combined)) {
    return {
      valid: false,
      e164: null,
      error: 'Enter 6 to 14 valid digits for E.164 format (leave blank to skip phone alerts).',
    };
  }
  return { valid: true, e164: combined, error: null };
}

export const VoyageProgressLine: React.FC<{
  stops: Array<{ id: string; label: string; kind?: string; completed?: boolean }>;
  progressPct: number;
  etaMinutes?: number | null;
  distanceRemainingMeters?: number;
  reducedMotion?: boolean;
}> = ({ stops, progressPct, etaMinutes, distanceRemainingMeters, reducedMotion = false }) => {
  const clampedPct = Math.max(0, Math.min(100, Math.round(progressPct)));
  return (
    <div
      data-testid="f10-voyage-line"
      className="rounded-2xl ch-glass p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-extrabold text-[var(--accent-hover)] uppercase tracking-wider">
          Voyage Progress · {clampedPct}%
        </span>
        <span className="font-semibold text-[var(--text-muted)]">
          {typeof distanceRemainingMeters === 'number'
            ? distanceRemainingMeters >= 1000
              ? `${(distanceRemainingMeters / 1000).toFixed(1)} km remaining`
              : `${distanceRemainingMeters} m remaining`
            : 'Active route'}
          {etaMinutes !== null && etaMinutes !== undefined ? ` · ETA ${etaMinutes}m` : ''}
        </span>
      </div>

      {/* Horizontal voyage track with moving copper boat icon */}
      <div className="relative pt-5 pb-1">
        <div className="h-2 w-full rounded-full bg-[var(--bg-raised)] overflow-hidden border border-[var(--border-soft)]">
          <div
            className="h-full rounded-full bg-[var(--accent)] shadow-[0_0_12px_var(--glow)] ch-ease"
            style={{ width: `${clampedPct}%` }}
          />
        </div>
        <div
          aria-hidden="true"
          className={`absolute top-0 -translate-x-1/2 flex items-center justify-center ${
            reducedMotion ? '' : 'ch-ease'
          }`}
          style={{ left: `${Math.max(4, Math.min(96, clampedPct))}%` }}
        >
          <span className="inline-flex h-6 w-6 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] border-2 border-[var(--text-primary)] shadow items-center justify-center">
            <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="currentColor">
              <path d="M4 16l2-7h12l2 7-8 4-8-4zm7-9V3h2v4h-2z" />
            </svg>
          </span>
        </div>
      </div>

      {/* Stop nodes */}
      {stops.length > 0 && (
        <ol className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]" aria-label="Waterway route stops">
          {stops.map((stop, idx) => (
            <li
              key={stop.id}
              className={`rounded-xl px-2.5 py-1.5 border flex items-center gap-1.5 ${
                stop.completed
                  ? 'bg-[var(--go-surface)] border-[var(--go-border)] text-[var(--go)] font-bold'
                  : 'bg-[var(--bg-raised)] border-[var(--border-soft)] text-[var(--text-secondary)]'
              }`}
            >
              <span className="shrink-0 font-extrabold">{stop.completed ? '✓' : idx + 1}</span>
              <span className="truncate">{stop.label}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
};

export const TripCompleteScreen: React.FC<{
  tourTitle: string;
  totalMinutes: number;
  totalMeters: number;
  stopsVisited: string[];
  onBookAnother?: () => void;
  onViewTicket?: () => void;
  onSubmitRating?: (rating: number, note: string) => void;
}> = ({ tourTitle, totalMinutes, totalMeters, stopsVisited, onBookAnother, onViewTicket, onSubmitRating }) => {
  const [rating, setRating] = useState(5);
  const [note, setNote] = useState('');
  const [submitted, setSubmitted] = useState(false);

  return (
    <Card
      data-testid="f10-trip-complete"
      className="p-6 sm:p-8 border-2 border-[var(--go-border)] bg-[var(--bg-raised)] space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <StatusChip label="COMPLETED · VOYAGE LOGGED" tone="emerald" />
          <h2 className="font-display-italic text-2xl font-bold text-[var(--text-primary)] mt-1">
            Thank you for sailing with us!
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            {tourTitle} arrived safely along the Kerala waterway route.
          </p>
        </div>
        <div className="h-12 w-12 rounded-2xl bg-[var(--go-surface)] border border-[var(--go-border)] text-[var(--go)] flex items-center justify-center shadow-md">
          <Icon name="check" className="w-6 h-6" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="rounded-2xl ch-glass p-4">
          <p className="uppercase tracking-wider font-bold text-[10px] text-[var(--text-muted)]">Total Voyage Time</p>
          <p className="font-display text-2xl font-bold text-[var(--text-primary)] mt-1">{totalMinutes} mins</p>
        </div>
        <div className="rounded-2xl ch-glass p-4">
          <p className="uppercase tracking-wider font-bold text-[10px] text-[var(--text-muted)]">Waterway Distance</p>
          <p className="font-display text-2xl font-bold text-[var(--text-primary)] mt-1">
            {(totalMeters / 1000).toFixed(2)} km
          </p>
        </div>
        <div className="rounded-2xl ch-glass p-4">
          <p className="uppercase tracking-wider font-bold text-[10px] text-[var(--text-muted)]">Stops Visited</p>
          <p className="font-display text-2xl font-bold text-[var(--text-primary)] mt-1">{stopsVisited.length}</p>
        </div>
      </div>

      <div className="rounded-2xl ch-glass p-4 space-y-2">
        <p className="text-xs font-extrabold uppercase tracking-wider text-[var(--accent-hover)]">Stops Completed</p>
        <div className="flex flex-wrap gap-2">
          {stopsVisited.map((stop) => (
            <StatusChip key={stop} label={`✓ ${stop}`} tone="emerald" />
          ))}
        </div>
      </div>

      <div className="rounded-2xl ch-glass p-4 space-y-3">
        <p className="text-xs font-extrabold uppercase tracking-wider text-[var(--accent-hover)]">Rate Your Cruise</p>
        {submitted ? (
          <p className="text-sm font-bold text-[var(--go)]">
            Thanks for sharing a {rating}/5 rating with your local guide team!
          </p>
        ) : (
          <>
            <div className="flex items-center gap-2" role="radiogroup" aria-label="Trip rating">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  role="radio"
                  aria-checked={rating === star}
                  aria-label={`${star} star${star > 1 ? 's' : ''}`}
                  onClick={() => setRating(star)}
                  className={`min-h-[44px] min-w-[44px] rounded-xl border text-base font-bold ch-ease ${
                    star <= rating
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                      : 'bg-[var(--bg-base)] text-[var(--text-muted)] border-[var(--border-soft)]'
                  }`}
                >
                  ★
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional note for guide & crew..."
                className="flex-1 min-w-[200px] min-h-[44px] rounded-xl border border-[var(--border-soft)] bg-[var(--bg-base)] px-3.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
              <Button
                size="sm"
                onClick={() => {
                  setSubmitted(true);
                  onSubmitRating?.(rating, note);
                }}
              >
                Submit Rating
              </Button>
            </div>
          </>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        {onBookAnother && <Button onClick={onBookAnother}>Book Another Tour</Button>}
        {onViewTicket && (
          <Button variant="outline" onClick={onViewTicket}>
            View QR Ticket
          </Button>
        )}
      </div>
    </Card>
  );
};

export const PhoneConsentField: React.FC<{
  countryCode: string;
  nationalPhone: string;
  preferredLanguage: LanguageCode;
  voiceConsent: boolean;
  onChangeCountryCode: (v: string) => void;
  onChangeNationalPhone: (v: string) => void;
  onChangeLanguage: (v: LanguageCode) => void;
  onChangeConsent: (v: boolean) => void;
}> = ({
  countryCode,
  nationalPhone,
  preferredLanguage,
  voiceConsent,
  onChangeCountryCode,
  onChangeNationalPhone,
  onChangeLanguage,
  onChangeConsent,
}) => {
  const check = validateE164Phone(countryCode, nationalPhone);
  return (
    <div
      data-testid="f11-phone-consent-field"
      className="rounded-2xl ch-glass p-4 space-y-3 text-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-extrabold uppercase tracking-wider text-[var(--accent-hover)]">
          Arrival Voice Alerts (Optional)
        </span>
        <StatusChip label="Optional · SMS/QR works without phone" tone="sky" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
        <div className="sm:col-span-4">
          <label htmlFor="ke-country-code" className="block font-semibold text-[var(--text-secondary)] mb-1">
            Country
          </label>
          <select
            id="ke-country-code"
            value={countryCode}
            onChange={(e) => onChangeCountryCode(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-[var(--border-soft)] bg-[var(--bg-raised)] px-2.5 text-xs font-semibold text-[var(--text-primary)]"
          >
            {COUNTRY_DIAL_CODES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-4">
          <label htmlFor="ke-national-phone" className="block font-semibold text-[var(--text-secondary)] mb-1">
            Mobile Number (Optional)
          </label>
          <input
            id="ke-national-phone"
            type="tel"
            inputMode="tel"
            value={nationalPhone}
            onChange={(e) => onChangeNationalPhone(e.target.value)}
            placeholder="9876543210"
            className="w-full min-h-[44px] rounded-xl border border-[var(--border-soft)] bg-[var(--bg-raised)] px-3 text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
        </div>

        <div className="sm:col-span-4">
          <label htmlFor="ke-voice-lang" className="block font-semibold text-[var(--text-secondary)] mb-1">
            Call Language
          </label>
          <select
            id="ke-voice-lang"
            value={preferredLanguage}
            onChange={(e) => onChangeLanguage(e.target.value as LanguageCode)}
            className="w-full min-h-[44px] rounded-xl border border-[var(--border-soft)] bg-[var(--bg-raised)] px-2.5 text-xs font-semibold text-[var(--text-primary)]"
          >
            {VOICE_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.nativeLabel} ({l.label})
              </option>
            ))}
          </select>
        </div>
      </div>

      {!check.valid && check.error && (
        <p role="alert" className="font-semibold text-[var(--risk)]">
          {check.error}
        </p>
      )}
      {check.valid && check.e164 && (
        <p className="text-[11px] font-mono text-[var(--text-muted)]">
          Formatted E.164: {check.e164} · Masked display: {maskPhoneNumber(check.e164)}
        </p>
      )}

      <label className="flex items-start gap-2.5 cursor-pointer pt-1">
        <input
          type="checkbox"
          data-testid="f11-voice-consent-checkbox"
          checked={voiceConsent}
          onChange={(e) => onChangeConsent(e.target.checked)}
          className="mt-0.5 h-5 w-5 rounded border-[var(--border-strong)] shrink-0"
        />
        <span className="text-[var(--text-primary)] leading-relaxed">
          Call me with an automated voice message when my boat is about to arrive. You can turn this off anytime.
        </span>
      </label>
    </div>
  );
};

export const IncomingCallModal: React.FC<{
  open: boolean;
  mode: 'MOCK' | 'LIVE';
  tourTitle: string;
  stopName: string;
  etaMinutes: number;
  callKind?: 'ARRIVAL' | 'WEATHER_CANCELLATION';
  cancellationReason?: string;
  maskedPhone: string;
  language: LanguageCode;
  transcript: string;
  busy?: boolean;
  onRespond: (choice: 'COMING' | 'NEED_MORE_TIME') => void;
  onDismiss: () => void;
}> = ({
  open,
  mode,
  tourTitle,
  stopName,
  etaMinutes,
  callKind = 'ARRIVAL',
  cancellationReason,
  maskedPhone,
  language,
  transcript,
  busy = false,
  onRespond,
  onDismiss,
}) => {
  if (!open) return null;
  const isWeatherCancel = callKind === 'WEATHER_CANCELLATION';
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isWeatherCancel ? 'Incoming weather cancellation voice call' : 'Incoming boat arrival voice call'}
      data-testid="f11-incoming-call-modal"
      className="fixed inset-0 z-50 bg-[var(--bg-base)]/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        className={`w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[var(--bg-raised)] text-[var(--text-primary)] border shadow-[var(--shadow-glow)] p-6 space-y-5 ${
          isWeatherCancel ? 'border-[var(--risk-border)]' : 'border-[var(--border-strong)]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <SimulationBadge
            mode={mode === 'MOCK' ? 'SIMULATION' : 'GEMINI'}
            label={
              mode === 'MOCK'
                ? isWeatherCancel
                  ? 'SIMULATION · WEATHER CANCEL CALL'
                  : 'SIMULATION · VOICE PREVIEW'
                : isWeatherCancel
                  ? 'LIVE WEATHER CANCEL CALL'
                  : 'LIVE VOICE CALL'
            }
          />
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[44px] px-3 rounded-xl ch-glass hover:border-[var(--border-strong)] text-xs font-bold text-[var(--text-primary)]"
          >
            Miss / Dismiss
          </button>
        </div>

        <div className="text-center space-y-1.5">
          <div
            className={`mx-auto w-14 h-14 rounded-full flex items-center justify-center ring-8 ${
              isWeatherCancel
                ? 'bg-[var(--risk)] text-white ring-[var(--risk-surface)]'
                : 'bg-[var(--accent)] text-[var(--accent-ink)] ring-[var(--glow)]'
            }`}
          >
            <Icon name={isWeatherCancel ? 'rain' : 'bell'} className="w-7 h-7" />
          </div>
          <p
            className={`text-[11px] uppercase tracking-widest font-bold pt-1 ${
              isWeatherCancel ? 'text-[var(--risk)]' : 'text-[var(--accent-hover)]'
            }`}
          >
            {isWeatherCancel
              ? `Automated Weather Cancellation Call · ${language.toUpperCase()}`
              : `Automated Arrival Call · ${language.toUpperCase()}`}
          </p>
          <h3 className="font-display text-xl font-bold">{tourTitle}</h3>
          <p className="text-xs text-[var(--text-secondary)]">
            {isWeatherCancel
              ? `${cancellationReason ?? 'Unclear & unsafe weather'} · ${maskedPhone}`
              : (
                <>
                  Next stop: <strong>{stopName}</strong> (~{etaMinutes} min) · {maskedPhone}
                </>
                )}
          </p>
        </div>

        <div className="rounded-2xl ch-glass p-4 text-xs text-[var(--text-primary)] leading-relaxed">
          <p
            className={`text-[10px] uppercase tracking-wider font-bold mb-1 ${
              isWeatherCancel ? 'text-[var(--risk)]' : 'text-[var(--accent-hover)]'
            }`}
          >
            Spoken Script Preview
          </p>
          <p>&ldquo;{transcript}&rdquo;</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Button
            variant={isWeatherCancel ? 'danger' : 'accent'}
            loading={busy}
            onClick={() => onRespond('COMING')}
            className="w-full justify-center"
          >
            {isWeatherCancel ? '1: Acknowledge notice' : "1: I'm coming"}
          </Button>
          <Button
            variant="outline"
            loading={busy}
            onClick={() => onRespond('NEED_MORE_TIME')}
            className="w-full justify-center"
          >
            {isWeatherCancel ? '2: Request callback' : '2: I need more time'}
          </Button>
        </div>
      </div>
    </div>
  );
};
