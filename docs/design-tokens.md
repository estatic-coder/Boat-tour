# Copper Horizon (V3) Design Tokens & WCAG AA Audit

This document specifies the **V3 "Copper Horizon"** design system (`packages/ui-kit/src/tokens.css`), replacing the legacy V2 "Monsoon & Backwater" cream/teal theme. Light mode is intentionally omitted per the V3 cut order (`#0B0807` near-black dark mode is the sole product theme).

## 1. Semantic Token Reference

| Token | CSS Value | Semantic Role |
|---|---|---|
| `--bg-base` | `#0B0807` | Primary near-black warm canvas |
| `--bg-raised` | `#14100D` | Elevated card interior & form controls |
| `--bg-glass` | `rgba(255, 240, 225, 0.06)` | Frosted glass surface (`16–24px` backdrop blur) |
| `--bg-glass-strong` | `rgba(20, 16, 13, 0.88)` | Scrolled nav, modals, floating HUD overlays |
| `--border-soft` | `rgba(255, 220, 190, 0.14)` | Subtle glass perimeter border |
| `--border-strong` | `rgba(255, 220, 190, 0.28)` | Active inputs & highlighted containers |
| `--text-primary` | `#F6EFE8` | Headlines & primary body ink |
| `--text-secondary` | `#CBBFB3` | Subheadings, captions, secondary metadata |
| `--text-muted` | `#ABA096` | Eyebrows, muted labels, timestamps (adjusted from `#9A8C80` to clear WCAG AA over tinted status chips) |
| `--accent` | `#E8743B` | Copper primary CTA fill & route progress stroke |
| `--accent-hover` | `#F08A55` | Hovered CTA & copper large/display accent ink |
| `--accent-ink` | `#1A0D06` | High-contrast ink rendered on `--accent` buttons |
| `--glow` | `rgba(232, 116, 59, 0.45)` | Horizon rim light, CTA pulse halo, card hover |
| `--ember-gradient` | `180deg #FFB27A → #E8743B → #8A2F0E` | Brand mark, horizon flares, sky transition |
| `--go` / `--go-surface` | `#5FCB8A` / `rgba(95, 203, 138, 0.12)` | Healthy / Go / On-time / Confirmed |
| `--watch` / `--watch-surface` | `#F2B84B` / `rgba(242, 184, 75, 0.12)` | Watch / Approaching / Delayed / Pending |
| `--risk` / `--risk-surface` | `#FF6B57` / `rgba(255, 107, 87, 0.12)` | Cancelled / Risk Breach / Destructive Error |
| `--info` / `--info-surface` | `#7FB7FF` / `rgba(127, 183, 255, 0.12)` | Telemetry / Read-Only / Concierge / SSE |
| `--water-deep` | `#07161C` | Loader ocean & `MapFallback` waterway base |
| `--water-mid` | `#0E3A44` | Parallax wave crest & waterway fill |
| `--water-foam` | `#CFEFF0` | Wave foam highlights & ship wake |

## 2. Measured WCAG AA Contrast Ratios

Measured via W3C relative luminance contrast calculation (alpha-composited against `#0B0807` and `#14100D` where translucent; target ≥ 4.5:1 normal text, ≥ 3.0:1 UI / large text):

| Foreground Token | Background Surface | Measured Ratio | Status |
|---|---|---|---|
| `--text-primary` (`#F6EFE8`) | `--bg-base` (`#0B0807`) | **17.52 : 1** | Pass (AAA) |
| `--text-primary` (`#F6EFE8`) | `--bg-raised` (`#14100D`) | **16.61 : 1** | Pass (AAA) |
| `--text-primary` (`#F6EFE8`) | `--bg-glass` (`rgba(255,240,225,0.06)`) | **15.79 : 1** | Pass (AAA) |
| `--text-secondary` (`#CBBFB3`) | `--bg-base` (`#0B0807`) | **11.07 : 1** | Pass (AAA) |
| `--text-secondary` (`#CBBFB3`) | `--bg-raised` (`#14100D`) | **10.49 : 1** | Pass (AAA) |
| `--text-secondary` (`#CBBFB3`) | `--bg-glass` (`rgba(255,240,225,0.06)`) | **9.97 : 1** | Pass (AAA) |
| `--text-muted` (`#ABA096`) | `--bg-base` (`#0B0807`) | **7.79 : 1** | Pass (AAA) |
| `--text-muted` (`#ABA096`) | `--bg-raised` (`#14100D`) | **7.39 : 1** | Pass (AAA) |
| `--text-muted` (`#ABA096`) | `--bg-glass` (`rgba(255,240,225,0.06)`) | **7.07 : 1** | Pass (AAA) |
| `--text-muted` (`#ABA096`) | `--go-surface` on glass (`#222C22`) | **5.65 : 1** | Pass (AA) |
| `--text-muted` (`#ABA096`) | `--watch-surface` on glass (`#34291B`) | **5.54 : 1** | Pass (AA) |
| `--accent-ink` (`#1A0D06`) | `--accent` (`#E8743B`) | **6.33 : 1** | Pass (AA) |
| `--accent-ink` (`#1A0D06`) | `--accent-hover` (`#F08A55`) | **7.67 : 1** | Pass (AAA) |
| `--accent` (`#E8743B`) | `--bg-base` (`#0B0807`) | **6.65 : 1** | Pass (AA) |
| `--accent` (`#E8743B`) | `--bg-raised` (`#14100D`) | **6.30 : 1** | Pass (AA) |
| `--accent-hover` (`#F08A55`) | `--bg-raised` (`#14100D`) | **7.63 : 1** | Pass (AAA) |
| `--go` (`#5FCB8A`) | `--go-surface` on `--bg-base` | **8.35 : 1** | Pass (AAA) |
| `--go` (`#5FCB8A`) | `--go-surface` on `--bg-raised` | **7.69 : 1** | Pass (AAA) |
| `--watch` (`#F2B84B`) | `--watch-surface` on `--bg-base` | **9.25 : 1** | Pass (AAA) |
| `--watch` (`#F2B84B`) | `--watch-surface` on `--bg-raised` | **8.48 : 1** | Pass (AAA) |
| `--risk` (`#FF6B57`) | `--risk-surface` on `--bg-base` | **6.25 : 1** | Pass (AA) |
| `--risk` (`#FF6B57`) | `--risk-surface` on `--bg-raised` | **5.79 : 1** | Pass (AA) |
| `--info` (`#7FB7FF`) | `--info-surface` on `--bg-base` | **8.14 : 1** | Pass (AAA) |
| `--info` (`#7FB7FF`) | `--info-surface` on `--bg-raised` | **7.49 : 1** | Pass (AAA) |
| `--water-foam` (`#CFEFF0`) | `--water-deep` (`#07161C`) | **15.13 : 1** | Pass (AAA) |
| `--water-foam` (`#CFEFF0`) | `--water-mid` (`#0E3A44`) | **10.11 : 1** | Pass (AAA) |

## 3. Typography & Multiscript Support

- Display headings: `Instrument Sans` (italic option via `.font-display-italic`)
- Body UI: `Inter Tight` + `-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif`
- Monospace telemetry / hashes / percentages: `JetBrains Mono`
- Indicative fallbacks loaded cleanly across HTML shells: `Noto Sans Malayalam` and `Noto Sans Devanagari`.
