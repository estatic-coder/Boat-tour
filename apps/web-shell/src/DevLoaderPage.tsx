import React, { useState } from 'react';
import { Button, Card, CopperButton, ShipSvg, SiteLoader, StatusChip } from '@excursions/ui-kit';

export const DevLoaderPage: React.FC = () => {
  const [mode, setMode] = useState<'scrub' | 'play'>('scrub');
  const [progressPct, setProgressPct] = useState(50);
  const [speedMultiplier, setSpeedMultiplier] = useState<0.5 | 1 | 2>(1);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [overlayOpen, setOverlayOpen] = useState(false);

  return (
    <div className="space-y-6">
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-widest text-[var(--accent-hover)]">
              Copper Horizon · Dev / Admin Verification
            </p>
            <h2 className="font-display-italic text-2xl font-bold text-[var(--text-primary)]">
              SiteLoader Scrub &amp; Animation Controls
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip label={reducedMotion ? 'Reduced Motion: ON' : 'Motion: 60fps'} tone={reducedMotion ? 'amber' : 'emerald'} />
            <CopperButton
              size="sm"
              onClick={() => {
                setMode('play');
                setOverlayOpen(true);
              }}
            >
              Replay Live Crossing
            </CopperButton>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="rounded-2xl bg-[var(--bg-raised)] border border-[var(--border-soft)] p-4 space-y-2">
            <div className="flex items-center justify-between font-bold">
              <label htmlFor="dev-loader-slider" className="text-[var(--text-primary)]">
                Crossing Progress
              </label>
              <span className="font-mono text-[var(--accent-hover)]">{progressPct}%</span>
            </div>
            <input
              id="dev-loader-slider"
              data-testid="dev-loader-slider"
              type="range"
              min={0}
              max={100}
              value={progressPct}
              onChange={(e) => {
                setMode('scrub');
                setProgressPct(Number(e.target.value));
              }}
              className="w-full accent-[var(--accent)]"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {[0, 25, 50, 75, 100].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => {
                    setMode('scrub');
                    setProgressPct(v);
                  }}
                  className={`px-2.5 py-1 rounded-lg font-mono text-[11px] font-bold border ${
                    progressPct === v
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                      : 'ch-glass text-[var(--text-secondary)] border-[var(--border-soft)]'
                  }`}
                >
                  {v}%
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-[var(--bg-raised)] border border-[var(--border-soft)] p-4 space-y-2">
            <p className="font-bold text-[var(--text-primary)]">Speed Multiplier</p>
            <div className="flex gap-2">
              {([0.5, 1, 2] as const).map((s) => (
                <Button
                  key={s}
                  size="sm"
                  variant={speedMultiplier === s ? 'primary' : 'outline'}
                  onClick={() => setSpeedMultiplier(s)}
                >
                  {s}x
                </Button>
              ))}
            </div>
            <p className="text-[var(--text-muted)]">Applies to Replay Live Crossing (min 1.6s, max 6s).</p>
          </div>

          <div className="rounded-2xl bg-[var(--bg-raised)] border border-[var(--border-soft)] p-4 space-y-2">
            <p className="font-bold text-[var(--text-primary)]">Reduced Motion Toggle</p>
            <Button
              size="sm"
              data-testid="dev-loader-reduced-toggle"
              variant={reducedMotion ? 'primary' : 'outline'}
              onClick={() => setReducedMotion((v) => !v)}
            >
              {reducedMotion ? 'Disable Reduced Motion' : 'Simulate Reduced Motion'}
            </Button>
            <p className="text-[var(--text-muted)]">Disables ship pitch/bob, wave parallax &amp; wake ripples.</p>
          </div>
        </div>
      </Card>

      {/* Embedded Scrub Canvas for Deterministic Inspection & Screenshots */}
      <div className="relative h-[460px] rounded-3xl overflow-hidden border border-[var(--border-strong)] shadow-[var(--shadow-glass)]">
        <div className="relative w-full h-full">
          <div
            data-testid="dev-loader-stage"
            className="w-full h-full flex flex-col justify-between ch-vertical-grid relative overflow-hidden"
            style={{
              background: 'linear-gradient(180deg, #0B0807 0%, #241008 42%, #8A2F0E 64%, #07161C 65%, #07161C 100%)',
            }}
          >
            <div className="flex-1 flex flex-col items-center justify-center text-center px-6">
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-[var(--text-secondary)]">
                Malabar &amp; Backwaters · {progressPct}%
              </p>
              <h3 className="font-display-italic text-3xl font-bold text-[var(--text-primary)] mt-1">
                Loading your journey
              </h3>
            </div>
            <div className="relative h-40 w-full bg-gradient-to-b from-[var(--water-mid)] to-[var(--water-deep)] border-t-2 border-[var(--water-foam)]/55">
              <div
                data-testid="dev-loader-ship"
                data-reduced-motion={reducedMotion ? 'true' : 'false'}
                className={`absolute -top-14 left-0 w-44 pointer-events-none ${reducedMotion ? '' : 'ke-boat-bob'}`}
                style={{ transform: `translate3d(${-10 + (progressPct / 100) * 105}%, 0, 0)`, left: `${(progressPct / 100) * 80}%` }}
              >
                <ShipSvg className="w-full h-auto" />
              </div>
              <div className="absolute bottom-5 inset-x-10 h-1.5 rounded-full bg-[var(--bg-glass)] overflow-hidden">
                <div className="h-full bg-[var(--accent)]" style={{ width: `${progressPct}%` }} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {overlayOpen && (
        <SiteLoader
          variant="full"
          readySignal={true}
          controlledProgress={mode === 'scrub' ? progressPct / 100 : undefined}
          speedMultiplier={speedMultiplier}
          forcedReducedMotion={reducedMotion}
          onComplete={() => setOverlayOpen(false)}
        />
      )}
    </div>
  );
};
