import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DESTINATION_ARTWORK } from './assets/destinations.js';

export { DESTINATION_ARTWORK };

export const GlassCard: React.FC<
  React.HTMLAttributes<HTMLDivElement> & { strong?: boolean }
> = ({ strong = false, className = '', children, ...rest }) => (
  <div
    {...rest}
    className={`rounded-3xl ${strong ? 'ch-glass-strong' : 'ch-glass'} shadow-[var(--shadow-glass)] ${className}`}
  >
    {children}
  </div>
);

export const CopperButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { size?: 'sm' | 'md' | 'lg' }> = ({
  size = 'md',
  className = '',
  children,
  ...rest
}) => {
  const sizes = {
    sm: 'px-4 py-2 min-h-[44px] text-xs',
    md: 'px-5 py-2.5 min-h-[44px] text-sm',
    lg: 'px-6 py-3.5 min-h-[48px] text-sm',
  };
  return (
    <button
      type={rest.type ?? 'button'}
      {...rest}
      className={`inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-2xl font-bold bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] ch-glow-pulse ch-ease disabled:opacity-50 disabled:cursor-not-allowed ${sizes[size]} ${className}`}
    >
      {children}
    </button>
  );
};

export const GhostButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { size?: 'sm' | 'md' | 'lg' }> = ({
  size = 'md',
  className = '',
  children,
  ...rest
}) => {
  const sizes = {
    sm: 'px-3.5 py-2 min-h-[44px] text-xs',
    md: 'px-4 py-2.5 min-h-[44px] text-sm',
    lg: 'px-5 py-3.5 min-h-[48px] text-sm',
  };
  return (
    <button
      type={rest.type ?? 'button'}
      {...rest}
      className={`inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-2xl font-semibold ch-glass text-[var(--text-primary)] hover:border-[var(--border-strong)] ch-ease disabled:opacity-50 disabled:cursor-not-allowed ${sizes[size]} ${className}`}
    >
      {children}
    </button>
  );
};

export const HorizonGlow: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`pointer-events-none select-none overflow-hidden ${className}`} aria-hidden="true">
    <div
      className="mx-auto w-[140%] -ml-[20%] h-28 sm:h-40 rounded-[100%]"
      style={{
        background: 'var(--ember-radial)',
        borderTop: '2px solid rgba(255, 178, 122, 0.65)',
        boxShadow: '0 -12px 64px -8px var(--glow)',
      }}
    />
  </div>
);

const DOT_PRESETS = Array.from({ length: 28 }, (_, i) => ({
  id: i,
  left: `${4 + ((i * 37) % 92)}%`,
  bottom: `${8 + ((i * 23) % 72)}%`,
  size: i % 5 === 0 ? 4 : i % 2 === 0 ? 2.5 : 2,
  delay: `${((i * 0.37) % 3.6).toFixed(2)}s`,
  dur: `${(2.8 + (i % 4) * 0.7).toFixed(1)}s`,
}));

export const DotField: React.FC<{ reducedMotion?: boolean; className?: string }> = ({
  reducedMotion = false,
  className = '',
}) => (
  <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`} aria-hidden="true">
    {DOT_PRESETS.map((d) => (
      <span
        key={d.id}
        style={{
          left: d.left,
          bottom: d.bottom,
          width: `${d.size}px`,
          height: `${d.size}px`,
          backgroundColor: 'var(--accent-hover)',
          boxShadow: '0 0 8px var(--glow)',
          animation: reducedMotion ? 'none' : `chDotFloat ${d.dur} ease-in-out ${d.delay} infinite`,
          opacity: reducedMotion ? 0.45 : undefined,
        }}
        className="absolute rounded-full"
      />
    ))}
  </div>
);

const DEMO_STATUS_SLIDES = [
  {
    route: 'Alleppey: Boat 7 min away',
    detail: '14 guests, arrival calls sent via Punnamada NW3',
    chips: [
      { label: 'On time', tone: 'go' as const },
      { label: 'Weather: GO', tone: 'go' as const },
    ],
  },
  {
    route: 'Munnar: Shuttle climbing Ridge',
    detail: 'Guide Meera checked manifest · light mist 4.2 mm/h',
    chips: [
      { label: 'En route', tone: 'watch' as const },
      { label: 'Health 74/100', tone: 'watch' as const },
    ],
  },
  {
    route: 'Trivandrum: Evening Heritage Walk',
    detail: 'East Fort Gate · 3 multilingual slots verified',
    chips: [
      { label: '9 seats left', tone: 'info' as const },
      { label: 'Weather: GO', tone: 'go' as const },
    ],
  },
];

export const FloatingStatusCard: React.FC = () => {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setIdx((i) => (i + 1) % DEMO_STATUS_SLIDES.length), 4000);
    return () => clearInterval(t);
  }, []);
  const slide = DEMO_STATUS_SLIDES[idx];
  return (
    <div
      data-testid="v3-floating-status"
      className="ch-glass-strong rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 shadow-[var(--shadow-glow)] flex flex-wrap items-center justify-between gap-3 max-w-xl mx-auto"
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className="w-9 h-9 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] flex items-center justify-center shrink-0">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <path d="M4 15V4m0 0h11l-2 4 2 4H4" />
          </svg>
        </span>
        <div className="min-w-0 text-left">
          <p className="text-xs font-bold text-[var(--text-primary)] truncate">{slide.route}</p>
          <p className="text-[11px] text-[var(--text-secondary)] truncate">{slide.detail}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {slide.chips.map((c) => (
          <span
            key={c.label}
            className="px-2.5 py-0.5 rounded-full text-[10px] font-bold border"
            style={{
              backgroundColor:
                c.tone === 'go'
                  ? 'var(--go-surface)'
                  : c.tone === 'watch'
                    ? 'var(--watch-surface)'
                    : 'var(--info-surface)',
              color:
                c.tone === 'go' ? 'var(--go)' : c.tone === 'watch' ? 'var(--watch)' : 'var(--info)',
              borderColor:
                c.tone === 'go'
                  ? 'var(--go-border)'
                  : c.tone === 'watch'
                    ? 'var(--watch-border)'
                    : 'var(--info-border)',
            }}
          >
            {c.label}
          </span>
        ))}
        <span className="font-mono text-[10px] text-[var(--text-muted)] uppercase">DEMO DATA</span>
      </div>
    </div>
  );
};

const CAROUSEL_CARDS = [
  { key: 'kovalam', title: 'Kovalam Horizon', sub: 'Arabian Sea sunset jetty', img: DESTINATION_ARTWORK.kovalam },
  { key: 'munnar', title: 'Munnar Cloud Ridge', sub: 'Shola mist & tea slopes', img: DESTINATION_ARTWORK.munnar },
  { key: 'alleppey', title: 'Alleppey NW3', sub: 'Punnamada kettuvallam cruise', img: DESTINATION_ARTWORK.alleppey },
  { key: 'trivandrum', title: 'Trivandrum Fort', sub: 'Lantern heritage bazaar walk', img: DESTINATION_ARTWORK.trivandrum },
  { key: 'vembanad', title: 'Vembanad Lagoon', sub: 'Twilight backwater anchorage', img: DESTINATION_ARTWORK.vembanad },
];

export const PerspectiveCarousel: React.FC<{ pointerOffset?: { x: number; y: number }; reducedMotion?: boolean }> = ({
  pointerOffset = { x: 0, y: 0 },
  reducedMotion = false,
}) => (
  <div
    className="pointer-events-none select-none w-full overflow-hidden py-1 sm:py-2"
    aria-hidden="true"
  >
    <div
      className="flex items-center justify-center gap-3 sm:gap-5 transition-transform duration-300"
      style={{
        perspective: '1100px',
        transform: reducedMotion
          ? undefined
          : `translate3d(${(pointerOffset.x * -14).toFixed(1)}px, ${(pointerOffset.y * -8).toFixed(1)}px, 0)`,
      }}
    >
      {CAROUSEL_CARDS.map((card, i) => {
        const distFromCenter = i - 2;
        const opacity = Math.max(0.28, 1 - Math.abs(distFromCenter) * 0.28);
        const rotateY = reducedMotion ? 0 : distFromCenter * -10 + pointerOffset.x * 4;
        const translateY = Math.abs(distFromCenter) * 8;
        const scale = 1 - Math.abs(distFromCenter) * 0.06;
        return (
          <div
            key={card.key}
            className="relative w-28 sm:w-44 h-36 sm:h-44 rounded-2xl overflow-hidden border border-[var(--border-soft)] shrink-0"
            style={{
              opacity,
              transform: `rotateY(${rotateY.toFixed(1)}deg) translateY(${translateY}px) scale(${scale})`,
              boxShadow: distFromCenter === 0 ? 'var(--shadow-glow)' : 'var(--shadow-glass)',
            }}
          >
            <img src={card.img} alt="" className="w-full h-full object-cover" />
            <div
              className="absolute inset-0"
              style={{
                background: 'linear-gradient(180deg, rgba(11,8,7,0.18) 0%, rgba(11,8,7,0.86) 100%)',
              }}
            />
            <div className="absolute bottom-2.5 left-3 right-3">
              <p className="text-xs font-bold text-[var(--text-primary)] truncate">{card.title}</p>
              <p className="text-[10px] text-[var(--text-secondary)] truncate">{card.sub}</p>
            </div>
          </div>
        );
      })}
    </div>
  </div>
);

/**
 * Hand-authored original luxury cruise liner SVG (< 6 KB) for TideWatch:
 * swept clipper bow, tapered stern, aft funnel, bridge wing & radar mast,
 * 3 tiers of warm lit cabin/promenade windows, twin copper lifeboats, copper stripe,
 * and deep-teal waterline band.
 */
export const ShipSvg: React.FC<{ className?: string; flipped?: boolean }> = ({ className = '', flipped = false }) => (
  <svg
    viewBox="0 0 640 165"
    className={className}
    style={flipped ? { transform: 'scaleY(-1)' } : undefined}
    role="img"
    aria-label="TideWatch ocean cruise liner"
  >
    <defs>
      <linearGradient id="twHullWhite" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#FFFDFB" />
        <stop offset="72%" stopColor="#ECE3DA" />
        <stop offset="100%" stopColor="#CFC3B8" />
      </linearGradient>
      <linearGradient id="twHullShade" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#F6EFE8" />
        <stop offset="100%" stopColor="#B9ADA2" />
      </linearGradient>
      <linearGradient id="twCopperBelt" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#C85322" />
        <stop offset="50%" stopColor="#E8743B" />
        <stop offset="100%" stopColor="#FFB27A" />
      </linearGradient>
    </defs>

    {/* Aft Funnel & Top Radar Mast */}
    <g id="ship-superstructure">
      <path d="M114 48 C130 34 156 34 196 42 L212 52 L110 52 Z" fill="url(#twHullWhite)" />
      <path d="M132 16 L168 18 L178 44 L126 44 Z" fill="url(#twHullShade)" stroke="#D9CEC4" strokeWidth="1" />
      <path d="M130 16 L168 18 L169 24 L130 22 Z" fill="url(#twCopperBelt)" />
      <path d="M110 26 L130 26 L132 44 L108 44 Z" fill="url(#twHullWhite)" />
      {/* Forward Mast & Radars */}
      <path d="M352 16 L364 16 L372 44 L348 44 Z" fill="url(#twHullShade)" />
      <ellipse cx="358" cy="14" rx="16" ry="2.6" fill="#ECE3DA" />
      <line x1="364" y1="24" x2="386" y2="24" stroke="#FFB27A" strokeWidth="1.8" />
      <circle cx="384" cy="24" r="2.2" fill="#E8743B" />
    </g>

    {/* Upper Decks & Cantilevered Bridge */}
    <g id="ship-decks">
      <path d="M84 52 L448 52 L468 64 L72 64 Z" fill="url(#twHullWhite)" stroke="#E3D7CB" strokeWidth="0.9" />
      <path d="M62 64 L486 64 L508 78 L50 78 Z" fill="url(#twHullWhite)" stroke="#DDD0C3" strokeWidth="0.9" />
      <path d="M44 78 L516 78 L538 94 L32 94 Z" fill="url(#twHullWhite)" stroke="#D4C7BA" strokeWidth="0.9" />
      {/* Cantilevered Navigation Bridge Wing */}
      <path d="M342 42 L456 42 L486 58 L342 58 Z" fill="url(#twHullWhite)" />
      <path d="M446 56 L494 56 L490 65 L450 65 Z" fill="#1C252B" stroke="#FFB27A" strokeWidth="0.8" />
      {/* Radar Dome */}
      <circle cx="436" cy="40" r="3" fill="#F6EFE8" />
    </g>

    {/* Promenade Ribbon Windows & Lit Cabin Portholes */}
    <g id="ship-windows">
      <path d="M90 67 L478 67 L482 72 L86 72 Z" fill="#1B2A32" />
      <path d="M74 81 L508 81 L512 87 L70 87 Z" fill="#16232A" />
      {/* Warm Illuminated Cabin Portholes */}
      <g fill="#FFB27A">
        {Array.from({ length: 24 }, (_, i) => (
          <rect key={`u-${i}`} x={94 + i * 16} y="68" width="9" height="3" rx="1" fillOpacity="0.92" />
        ))}
        {Array.from({ length: 27 }, (_, i) => (
          <rect key={`m-${i}`} x={78 + i * 16} y="82.5" width="9" height="3.2" rx="1" fillOpacity="0.9" />
        ))}
      </g>
    </g>

    {/* Sleek Main Hull, Anchor Pocket, Copper Stripe & Teal Waterline */}
    <g id="ship-hull">
      <path
        d="M28 94 L616 94 C598 118 574 139 558 150 L54 150 C34 142 22 120 28 94 Z"
        fill="url(#twHullWhite)"
      />
      {/* Bow Shadow Crease */}
      <path d="M532 94 L616 94 C598 118 574 139 558 150 L542 150 Z" fill="url(#twHullShade)" fillOpacity="0.45" />
      {/* Hull Portholes */}
      <g fill="#26353D">
        {Array.from({ length: 28 }, (_, i) => (
          <rect key={`h1-${i}`} x={68 + i * 16} y="102" width="6" height="4.5" rx="1" />
        ))}
        {Array.from({ length: 25 }, (_, i) => (
          <rect key={`h2-${i}`} x={82 + i * 16} y="120" width="5" height="3.8" rx="1" fillOpacity="0.82" />
        ))}
      </g>
      {/* Signature Copper Stripe */}
      <path d="M26 111 L596 111 L591 115.5 L26 115.5 Z" fill="url(#twCopperBelt)" />
      {/* Deep Teal Waterline Boot-Top */}
      <path d="M40 140 L566 140 C562 145 559 148 558 150 L54 150 C46 147 42 144 40 140 Z" fill="#0E3A44" />
      <path d="M48 146 L561 146 L558 150 L54 150 Z" fill="#07161C" />
      {/* Bow Anchor Pocket */}
      <path d="M544 121 L556 121 L553 130 L542 130 Z" fill="#1C252B" />
      {/* Rim Highlight along Sheer Line */}
      <path d="M28 94 L616 94" stroke="#FFB27A" strokeWidth="1.4" strokeOpacity="0.85" />
    </g>

    {/* Twin Copper-Orange Lifeboats on Davits */}
    <g id="ship-lifeboats">
      <rect x="200" y="61" width="38" height="10" rx="5" fill="#E8743B" stroke="#1A0D06" strokeWidth="1" />
      <path d="M204 68 L234 68" stroke="#F6EFE8" strokeWidth="2.2" strokeLinecap="round" />
      <rect x="248" y="61" width="38" height="10" rx="5" fill="#E8743B" stroke="#1A0D06" strokeWidth="1" />
      <path d="M252 68 L282 68" stroke="#F6EFE8" strokeWidth="2.2" strokeLinecap="round" />
    </g>
  </svg>
);

export const WaterLayer: React.FC<{ reducedMotion?: boolean; className?: string }> = ({
  reducedMotion = false,
  className = '',
}) => (
  <div
    className={`relative w-full overflow-hidden ${className}`}
    style={{
      background: 'linear-gradient(180deg, rgba(14,58,68,0.92) 0%, var(--water-deep) 88%)',
      borderTop: '2px solid rgba(207, 239, 240, 0.55)',
    }}
    aria-hidden="true"
  >
    {/* Copper sun shimmer track on water */}
    <div
      className="absolute inset-x-0 top-0 h-16 opacity-60"
      style={{
        background: 'radial-gradient(ellipse 40% 90% at 50% 0%, rgba(255,178,122,0.5) 0%, rgba(232,116,59,0.18) 55%, transparent 100%)',
      }}
    />
    {/* 3 Parallax Wave SVG Paths */}
    <svg viewBox="0 0 1200 72" preserveAspectRatio="none" className={`absolute top-1 left-0 w-[200%] h-9 opacity-45 ${reducedMotion ? '' : 'ch-wave-slow'}`}>
      <path
        d="M0 24 Q75 8 150 24 T300 24 T450 24 T600 24 T750 24 T900 24 T1050 24 T1200 24 L1200 72 L0 72 Z"
        fill="#0E3A44"
      />
      <path d="M0 24 Q75 8 150 24 T300 24 T450 24 T600 24 T750 24 T900 24 T1050 24 T1200 24" stroke="#CFEFF0" strokeOpacity="0.4" strokeWidth="1.5" fill="none" />
    </svg>
    <svg viewBox="0 0 1200 72" preserveAspectRatio="none" className={`absolute top-6 left-0 w-[200%] h-10 opacity-60 ${reducedMotion ? '' : 'ch-wave-mid'}`}>
      <path
        d="M0 26 Q90 12 180 26 T360 26 T540 26 T720 26 T900 26 T1080 26 T1200 26 L1200 72 L0 72 Z"
        fill="#07161C"
      />
    </svg>
    <svg viewBox="0 0 1200 72" preserveAspectRatio="none" className={`absolute bottom-0 left-0 w-[200%] h-10 opacity-85 ${reducedMotion ? '' : 'ch-wave-fast'}`}>
      <path
        d="M0 30 Q60 18 120 30 T240 30 T360 30 T480 30 T600 30 T720 30 T840 30 T960 30 T1080 30 T1200 30 L1200 72 L0 72 Z"
        fill="#07161C"
      />
    </svg>
  </div>
);

const LOADER_TIPS = [
  'Securing live seats across Alleppey & Munnar ferries...',
  'Checking monsoon winds & marine swell safety bands...',
  'Syncing Ed25519 offline boarding passes...',
];

export const SiteLoader: React.FC<{
  readySignal: boolean;
  onComplete: () => void;
  controlledProgress?: number;
  speedMultiplier?: number;
  forcedReducedMotion?: boolean;
  variant?: 'full' | 'mini';
  headline?: string;
}> = ({
  readySignal,
  onComplete,
  controlledProgress,
  speedMultiplier = 1,
  forcedReducedMotion,
  variant = 'full',
  headline = 'Loading your journey',
}) => {
  const [systemReduced, setSystemReduced] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );
  const reducedMotion = forcedReducedMotion ?? systemReduced;

  const [progress, setProgress] = useState(controlledProgress ?? 0);
  const [revealing, setRevealing] = useState(false);
  const [tipIdx, setTipIdx] = useState(0);
  const completedRef = useRef(false);
  const progressRef = useRef(0);
  const startTimeRef = useRef(performance.now());
  const readyRef = useRef(readySignal);

  useEffect(() => {
    readyRef.current = readySignal;
  }, [readySignal]);

  useEffect(() => {
    if (typeof controlledProgress === 'number') {
      progressRef.current = controlledProgress;
      setProgress(controlledProgress);
    }
  }, [controlledProgress]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setSystemReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const t = setInterval(() => setTipIdx((i) => (i + 1) % LOADER_TIPS.length), 1800);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (typeof controlledProgress === 'number') return;
    const minMs = variant === 'mini' ? 600 : 1600;
    const maxMs = variant === 'mini' ? 600 : 6000;
    let rafId = 0;
    let pausedAt: number | null = null;

    const onVis = () => {
      if (document.hidden) pausedAt = performance.now();
      else if (pausedAt !== null) {
        startTimeRef.current += performance.now() - pausedAt;
        pausedAt = null;
      }
    };
    document.addEventListener('visibilitychange', onVis);

    const tick = (now: number) => {
      if (document.hidden) {
        rafId = requestAnimationFrame(tick);
        return;
      }
      const elapsed = (now - startTimeRef.current) * speedMultiplier;
      const minFraction = Math.min(1, elapsed / minMs);
      const maxHit = elapsed >= maxMs;
      const targetCap = readyRef.current || maxHit ? 1 : Math.min(0.84, 0.25 + (elapsed / maxMs) * 0.6);
      const next = Math.max(progressRef.current, Math.min(minFraction, targetCap));
      progressRef.current = next;
      setProgress(next);

      if (next >= 0.995 && minFraction >= 1) {
        if (!completedRef.current) {
          completedRef.current = true;
          progressRef.current = 1;
          setProgress(1);
          setRevealing(true);
          setTimeout(onComplete, variant === 'mini' ? 120 : 320);
        }
        return;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [controlledProgress, speedMultiplier, variant, onComplete]);

  if (variant === 'mini') {
    const pct = Math.round(progress * 100);
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="site-loader-mini"
        className="fixed top-0 inset-x-0 z-50 h-2 bg-[var(--water-deep)] border-b border-[var(--water-foam)]/30 pointer-events-none"
      >
        <div
          className="h-full bg-[var(--accent)]"
          style={{ width: `${pct}%`, transition: reducedMotion ? 'none' : 'width 120ms linear' }}
        />
        <div
          className="absolute -top-2 w-8 h-4"
          style={{ transform: `translate3d(${pct}vw, 0, 0)` }}
        >
          <ShipSvg className="w-full h-full" />
        </div>
      </div>
    );
  }

  const pct = Math.round(progress * 100);
  const shipTranslateVw = reducedMotion ? 14 : -78 + progress * 195;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="site-loader"
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      data-progress={pct}
      className={`fixed inset-0 z-50 flex flex-col justify-between overflow-hidden ch-vertical-grid transition-opacity duration-300 ${
        revealing ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        background: 'linear-gradient(180deg, #0B0807 0%, #241008 40%, #8A2F0E 58%, #0E3A44 62%, #07161C 100%)',
      }}
    >
      {/* Sky region (top 58%) */}
      <div className="relative flex-1 flex flex-col items-center justify-center px-6 pt-8 text-center">
        <DotField reducedMotion={reducedMotion} />
        <div
          className="pointer-events-none absolute -bottom-10 left-1/2 -translate-x-1/2 w-[125%] h-44 rounded-[100%]"
          style={{ background: 'var(--ember-radial)' }}
          aria-hidden="true"
        />
        <div className="relative z-10 space-y-2 max-w-lg">
          <p className="font-mono text-xs uppercase tracking-[0.22em] text-[var(--text-secondary)]">
            TideWatch · {pct}%
          </p>
          <h2 className="font-display-italic text-3xl sm:text-5xl font-bold text-[var(--text-primary)] tracking-tight">
            {headline}
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">{LOADER_TIPS[tipIdx]}</p>
        </div>
      </div>

      {/* Whole-viewport ocean crossing with dominant luxury cruise ship */}
      <div className="relative h-[42vh] min-h-[230px] w-full">
        {/* Moving Ship container */}
        <div
          data-testid="site-loader-ship"
          className={`absolute -top-24 sm:-top-32 left-0 w-[84vw] sm:w-[62vw] max-w-[780px] pointer-events-none ${reducedMotion ? '' : 'ke-boat-bob'}`}
          style={{
            transform: `translate3d(${shipTranslateVw}vw, 0, 0)`,
            willChange: 'transform',
          }}
        >
          {/* Foam wake behind stern */}
          {!reducedMotion && (
            <div
              className="absolute bottom-3 -left-28 w-36 h-3 rounded-full opacity-80"
              style={{
                background: 'linear-gradient(90deg, transparent 0%, var(--water-foam) 100%)',
              }}
            />
          )}
          <ShipSvg className="w-full h-auto drop-shadow-[0_10px_28px_rgba(232,116,59,0.38)]" />
          {/* Soft 25% blurred reflection on water */}
          {!reducedMotion && (
            <div className="opacity-25 blur-[2px] -mt-2 pointer-events-none">
              <ShipSvg className="w-full h-auto" flipped />
            </div>
          )}
        </div>

        <WaterLayer reducedMotion={reducedMotion} className="w-full h-full" />

        {/* Waterline horizontal reveal wipe bar at bottom */}
        <div className="absolute bottom-6 inset-x-8 sm:inset-x-24 h-1.5 rounded-full bg-[rgba(255,240,225,0.14)] overflow-hidden">
          <div
            className="h-full rounded-full bg-[var(--accent)]"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </div>
  );
};

export const MiniBoatCanvas: React.FC = () => {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => (t + 1) % 4), 1800);
    return () => clearInterval(id);
  }, []);
  const steps = ['BOARDING', 'CRUISING', 'APPROACHING', 'ARRIVED', 'COMPLETED'];
  const progress = [18, 46, 76, 98][tick];
  return (
    <div className="ch-glass rounded-3xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--accent-hover)]">Live Sheet · F10 Waterway Sync</p>
          <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">Punnamada Jetty → Kuttanad Dock</h3>
        </div>
        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[var(--go-surface)] text-[var(--go)] border border-[var(--go-border)]">
          {steps[tick]} · {progress}%
        </span>
      </div>
      <div className="rounded-2xl p-4 border border-[var(--border-soft)] bg-[var(--water-deep)] overflow-hidden relative">
        <svg viewBox="0 0 420 90" className="w-full h-24" role="img" aria-label="Animated Alleppey boat path preview">
          <path d="M18 68 Q95 66 130 56 T245 36 T402 22" fill="none" stroke="var(--water-foam)" strokeOpacity="0.28" strokeWidth="4" strokeDasharray="6 6" />
          <path d="M18 68 Q95 66 130 56 T245 36 T402 22" fill="none" stroke="var(--accent)" strokeWidth="4" strokeDasharray="450" strokeDashoffset={450 - (progress / 100) * 450} />
          <circle cx="18" cy="68" r="5" fill="var(--go)" />
          <circle cx="185" cy="45" r="5" fill="var(--water-foam)" />
          <circle cx="402" cy="22" r="6" fill="var(--accent)" />
        </svg>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-center">
        {steps.map((s, i) => (
          <div
            key={s}
            className={`rounded-xl py-1.5 px-1.5 text-[10px] font-bold border truncate ${
              i <= tick
                ? 'bg-[rgba(232,116,59,0.16)] border-[var(--accent)] text-[var(--text-primary)]'
                : 'bg-[var(--bg-glass)] border-[var(--border-soft)] text-[var(--text-muted)]'
            }`}
          >
            {s}
          </div>
        ))}
      </div>
    </div>
  );
};
