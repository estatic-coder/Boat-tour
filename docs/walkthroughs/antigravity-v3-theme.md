# Antigravity V3 Theme Override ("Copper Horizon") Walkthrough

## Objective
Replace the legacy V2 "Monsoon & Backwater" cream/teal design system across `@excursions/ui-kit`, `apps/web-shell`, `apps/mfe-tour-search`, `apps/mfe-live-pickup`, and `apps/mfe-guide-checkin` with the dark **Copper Horizon** visual system, add the full V3 landing page on `/` (`LandingPage.tsx`), build the SVG cruise liner crossing overlay (`SiteLoader`, `ShipSvg`, `WaterLayer`) + `/dev/loader` inspection controls (`DevLoaderPage.tsx`), dark-style OSM map & F10 copper boat/route presentation, verify zero remaining V2 tokens, and prove WCAG AA contrast, Axe compliance, and responsive behavior.

## Files Created / Modified
- **Design System & Shared Kit (`packages/ui-kit`)**
  - `packages/ui-kit/src/assets/destinations.ts` — Local warm-sunset copper SVG destination artwork (`DESTINATION_ARTWORK`) replacing hotlinked Unsplash URLs.
  - `packages/ui-kit/src/tokens.css` — Copper Horizon tokens (`--bg-base #0B0807`, `--bg-raised #14100D`, `--bg-glass`, `--text-primary #F6EFE8`, `--text-secondary #CBBFB3`, `--text-muted #ABA096`, `--accent #E8743B`, `--accent-hover #F08A55`, `--accent-ink #1A0D06`, `--glow`, `--ember-gradient`, `--go #5FCB8A`, `--watch #F2B84B`, `--risk #FF6B57`, `--info #7FB7FF`, `--water-deep/mid/foam`), textures (`.ch-vertical-grid`, `.ch-film-grain`), `.ch-glass` / `.ch-glass-strong`, `.ch-dark-map` OSM dark tile filter + attribution contrast styling, and `prefers-reduced-motion` rules.
  - `packages/ui-kit/src/v3-horizon.tsx` — `GlassCard`, `CopperButton`, `GhostButton`, `HorizonGlow`, `DotField`, `FloatingStatusCard`, `PerspectiveCarousel`, `<4 KB` layered `ShipSvg`, `WaterLayer`, `SiteLoader` (`1.6s` min / `6.0s` max full crossing, `sessionStorage` gating, `600ms` mini route strip, `prefers-reduced-motion`), and `MiniBoatCanvas`.
  - `packages/ui-kit/src/components.tsx`, `packages/ui-kit/src/v2-1-components.tsx`, `packages/ui-kit/src/index.tsx`, `packages/ui-kit/src/api/mock-server.ts` — All shared components restyled to V3 tokens; dark-glass `BoardingPassTicket` with high-contrast white QR tile; local destination artwork in fixtures.
- **Shell & Micro-Frontends**
  - `apps/web-shell/index.html` & `apps/mfe-{tour-search,live-pickup,guide-checkin}/index.html` — Google Fonts (`Instrument Sans` italic, `Inter Tight`, `JetBrains Mono`, `Noto Sans Malayalam`, `Noto Sans Devanagari`), `#0B0807` canvas defaults, plus inline pre-JS `#ch-boot-loader` shell.
  - `apps/web-shell/src/LandingPage.tsx` — Full 8-section V3 Landing page on `/` (Hero + PerspectiveCarousel + F5 Concierge, Live Sheet `MiniBoatCanvas`, How It Works, Weather Guard split showcase + sample F3 `DecisionReceipt`, Destinations with `HealthChip`, `DEMO DATA` trust band, 4-language native switcher, FAQ accordion, Closing CTA, Footer).
  - `apps/web-shell/src/DevLoaderPage.tsx` — `/dev/loader` scrub slider (`0/25/50/75/100%`), speed multiplier (`0.5x/1x/2x`), and reduced-motion simulation route.
  - `apps/web-shell/src/App.tsx` — Sticky transparent-to-glass nav, mobile bottom nav & `BottomSheet` menu, full `SiteLoader` & `600ms` mini route transition orchestration, non-blocking initial-fetch retry banner, dark Demo Control Panel & Sign-In modal; light-mode toggle cut first per V3 cut order.
  - `apps/mfe-tour-search/src/TourSearchApp.tsx`, `apps/mfe-live-pickup/src/LivePickupApp.tsx` (`.ch-dark-map` dark tiles + copper `#E8743B`/`#FFB27A` boat, pickup marker & route), `apps/mfe-live-pickup/src/index.css`, `apps/mfe-guide-checkin/src/GuideCheckinApp.tsx`, `apps/web-shell/src/AdminOpsViews.tsx`.
- **Documentation & E2E Tests**
  - `docs/design-tokens.md` — Full token table and measured WCAG AA contrast ratios (`#ABA096` muted ink adjusted from `#9A8C80` to clear ≥ 5.5:1 even inside tinted `go-surface`/`watch-surface` cards).
  - `tests/e2e/workflows.spec.ts` — Updated Workflows 1–3, Role Guard, F10/F11, and added `V3 Copper Horizon: Landing Hero, SiteLoader Session Lifecycle, 6s Max Exit, Reduced Motion & /dev/loader Screenshots + Video`.

## Commands Run & Observed Results
1. **Leftover V2 Token Grep**: Zero V2 token variables (`bg-surface-*`, `bg-canvas`, `lagoon-*`, `--primary`, `--danger-*`, cream/teal hexes `#FBF7F0`, `#0B4F5C`, `#1B8A8F`) remain across `packages/ui-kit/src` and `apps/*/src`.
2. **Build, Typecheck & Lint**: `pnpm --filter ./packages/ui-kit build`, `pnpm build` (all 5 frontends), `pnpm typecheck`, and `pnpm lint` (`pnpm -r --if-present lint`) exited `0`.
3. **Unit Tests (`pnpm test` / `vitest run`)**: **10 test files, 52/52 tests passed** (`1.09s`).
4. **Playwright E2E + `@axe-core/playwright` (`VITE_API_MODE=mock` on `http://127.0.0.1:4173`)**: **6/6 test suites passed (`32.3s`)** with **0 serious or critical Axe violations** across `/` Landing, Explore Tours, Tour Detail modal, Booking checkout stepper, QR Ticket, Cancellation notice, Live Pickup Map (dark Copper Horizon), Trip Complete, Guide Boarding Gate (at `1280px` & `390px`), and Admin Call Campaigns / Weather AI Ops. Verified first-visit `SiteLoader`, reload `sessionStorage` suppression, keyboard focusability after loader unmount, `prefers-reduced-motion`, and `< 7s` exit on aborted `/api/v1/tours` API calls.
5. **Performance & Lighthouse Honesty Note**: `lighthouse` binary is not installed offline in this environment (`which lighthouse` -> missing; offline sandbox prevents `npm` install). Using Playwright Chromium `PerformanceObserver` against `http://127.0.0.1:4173/` with the `1.6s` loader enabled measured: `FCP: 40ms`, `LCP: 180ms`, `CLS: 0.0001`, `loaderExitMs: 2441ms`.
6. **Live Docker Rebuild (`VITE_API_MODE=real`)**: Rebuilt `web-shell`, `mfe-tour-search`, `mfe-live-pickup`, and `mfe-guide-checkin` against live BFF `:3000/api/v1`.

## Artifacts Captured
- Screenshots (`docs/screenshots/`): `v3-landing-desktop.png`, `v3-landing-mobile.png`, `v3-loader-0.png`, `v3-loader-25.png`, `v3-loader-50.png`, `v3-loader-75.png`, `v3-loader-100.png`, `v3-loader-reduced.png`, `v3-booking.png`, `v3-ticket.png`, `v3-pickup-map.png`, `v3-guide-scan.png`, `v3-admin-weather.png`, `v3-live-landing.png`.
- Screen recordings (`docs/recordings/`): `v3-loader-reveal.webm` (1.2 MB), `wf1-walkthrough.webm` (1.9 MB), `v2-1-sail-and-calls.webm` (2.3 MB).
