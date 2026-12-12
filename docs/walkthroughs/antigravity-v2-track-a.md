# Antigravity V2 Walkthrough — Track A ("Monsoon & Backwater" + F4 On-Device Assistant)

## Objective
Deliver the V2 Track A UI upgrade (safe on `contracts-v1` while OpenCode Stage 0b `contracts-v2` is not yet tagged): WCAG AA verified Monsoon & Backwater semantic light/dark CSS tokens (`packages/ui-kit/src/tokens.css`), `Fraunces` + `Manrope` + `Noto Sans Malayalam` + `Noto Sans Devanagari` typography, V2 signature UI components, Filter `BottomSheet`, multilingual 4-script quick chips, Checkout `StatusStepper`, `BoardingPassTicket` scanner brightness boost, **F4 `"Can I make it?"`** pure on-device walking estimator + Leaflet walking line, Dark Mode switcher, PWA `beforeinstallprompt` install banner, and Demo Control Panel story progress bar.

## Files Changed
- `packages/ui-kit/src/tokens.css` — Light/Dark semantic tokens (`>=4.5:1` WCAG AA), shimmer, reduced-motion, display serif + Indic fallback fonts
- `packages/ui-kit/src/components.tsx` — Upgraded `Button` (`min-h-[44px]`), `StatusChip`, `HealthChip`, `StatusStepper`, `BottomSheet`, `LanguagePicker` (`English`, `മലയാളം`, `हिन्दी`, `Français`), `TourCard` V2 (seat meter + Health slot), `BoardingPassTicket` (perforation + Screen Boost), `WeatherSkyCard`, `RecoveryStat`, `DecisionReceipt`, `MapFallback`, `ToastStack`
- `apps/web-shell/index.html`, `apps/*/src/index.css` — Google Fonts + `tokens.css` imports
- `apps/mfe-tour-search/src/TourSearchApp.tsx` — Best Bet Today rail, 4-script quick chips, mobile filter `BottomSheet`, Checkout `StatusStepper`, Detail `WeatherSkyCard`
- `apps/mfe-live-pickup/src/pickup-assistant.ts` & `LivePickupApp.tsx` — F4 Haversine on-device `"Can I make it?"` assistant + client-only dashed walking path + mobile `BottomSheet`
- `apps/mfe-live-pickup/test/pickup-assistant.test.ts` — 3 unit tests for F4 timing/verdicts
- `apps/web-shell/src/App.tsx` — Dark Mode switcher, PWA install banner, Demo Control Panel Story Stepper (`1/6..6/6`), Module Federation-safe `max-md:hidden` responsive nav
- `tests/e2e/workflows.spec.ts` — Added `390px` horizontal-overflow assertion, Filter `BottomSheet`, F4 simulation, Boarding Pass screen-boost toggle, and Dark Mode capture

## Commands Run & Real Results
```bash
pnpm -r --if-present typecheck                                  # All 11 packages: exit 0
pnpm -r --if-present lint                                       # All 11 packages: exit 0
pnpm test                                                       # Test Files 8 passed (8), Tests 27 passed (27) in 1.08s
VITE_API_MODE=mock pnpm --filter @excursions/web-shell build    # Built cleanly (1.45s)
E2E_BASE_URL=http://127.0.0.1:6173 ./node_modules/.bin/playwright test --reporter=list
# -> 4 passed (7.7s), 0 serious/critical @axe-core/playwright violations across 5 screens
```

## Real Screenshots Updated (`docs/screenshots/`)
- Desktop Discovery + Multilingual 4-Script Chips: `docs/screenshots/wf1-search.png`
- Mobile Discovery (`390px`, zero horizontal overflow): `docs/screenshots/v2-discovery-mobile.png`
- Boarding Pass (`Screen Boosted for Scanner`): `docs/screenshots/v2-boarding-pass.png`
- Live Pickup + F4 `"Can I Make It?"` (Light Mode): `docs/screenshots/v2-live-pickup-f4.png`
- Live Pickup + F4 `"Can I Make It?"` (Dark Mode): `docs/screenshots/v2-dark-mode.png`

## Known Issues & Track B (`contracts-v2`) Gate
- **Track B Gated (`F1`, `F2`, `F3`, `F5`, `F6`, `F7`, `F8`, `F9`)**: `git tag -l` shows only `contracts-v1`; waiting on OpenCode Stage 0b (`contracts-v2`) approval & tag before wiring backend-dependent V2 endpoints.
- **Lighthouse CLI**: Not installed in this offline sandbox (`which lighthouse` unavailable); Axe accessibility + Playwright E2E ran directly on Chromium.
