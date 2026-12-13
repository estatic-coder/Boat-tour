# Antigravity Walkthrough — V2.1 Track A (`F10` Boat Animation & Pure UI Foundations)

- **Branch**: `master` (built cleanly over `contracts-v2` while awaiting OpenCode Stage 0c `contracts-v2.1`)
- **API Mode Verified**: `VITE_API_MODE=mock`
- **Contract Gate**: Zero modifications to `/packages/contracts/`. Filed **CR-011** in [docs/contract-requests.md](../contract-requests.md) documenting the Stage 0c (`contracts-v2.1`) OpenAPI, 6 events, demo endpoints (`/demo/sail`, `/demo/trigger-arrival-calls`), and fixture shapes needed for the remaining API-wired features (`F11` campaign table, `/admin/calls`, booking consent persistence, guide `"Guests alerted"`, incoming call SSE stream).

## Objective
Deliver all contract-safe **V2.1 Track A** capabilities now without guessing unapproved Stage 0c API routes:
1. **`F10` Curved Waterway Route-Following Boat Animation (`apps/mfe-live-pickup`, `packages/ui-kit`)**:
   - Pure TypeScript GeoJSON `LineString` cumulative arc-length & tangent bearing engine (`apps/mfe-live-pickup/src/route-geometry.ts`) so the boat interpolates strictly along curved Kerala waterway segments (`0–100%`) and never cuts straight across land.
   - 60 fps imperative Leaflet `L.DivIcon` SVG boat marker with rotation + hull bobbing, fading dotted wake trail, two-layer polyline (pale upcoming + dark travelled), stop pins with completion checkmarks (`✓`), `"Following Boat"` / `"Recenter Boat"` toggle, auto-zoom on `APPROACHING`, horizontal `VoyageProgressLine`, 5-step `TripPhase` stepper (`BOARDING -> CRUISING -> APPROACHING -> ARRIVED -> COMPLETED`), `APPROACHING` alert banner, and `TripCompleteScreen` (time, distance, stops visited, 1–5 star rating, `"Book Another Tour"`, `"View QR Ticket"`).
   - Upgraded `MapFallback` (`packages/ui-kit/src/components.tsx`) with a water-toned SVG curved route + rotated boat replay when OSM tiles fail.
   - Strict `prefers-reduced-motion: reduce` support: removes `.ke-boat-ripple` and `.ke-boat-bob` animations, disables wake trail, and jumps marker cleanly alongside the progress bar.
2. **`F11` Pure UI Primitives (`packages/ui-kit/src/v2-1-components.tsx`)**:
   - `PhoneConsentField` (country code picker, E.164 validator, native-script preferred language selector, **unchecked-by-default** opt-in checkbox, works cleanly without phone), `IncomingCallModal` (`SIMULATION` / `LIVE` badge, localized transcript, `"1: I'm coming"` / `"2: I need more time"`), and `maskPhoneNumber` (`+91******3210`, zero raw subscriber PII).

## Files Changed (Antigravity Owned)
- `packages/ui-kit/src/v2-1-components.tsx`, `src/components.tsx` (`MapFallback` SVG), `src/tokens.css`, `src/index.tsx`
- `apps/mfe-live-pickup/src/route-geometry.ts`, `src/LivePickupApp.tsx`, `test/route-geometry.test.ts`
- `apps/mfe-tour-search/test/v2-1-ui.test.ts`
- `tests/e2e/workflows.spec.ts`
- `docs/contract-requests.md` (`CR-011`), `docs/screenshots/wf2-*.png`, `docs/screenshots/v2-dark-mode.png`, `docs/screenshots/v2-live-pickup-*.png`, `docs/task-list.md`

## Commands Run & Real Results
1. **Frontend Typecheck, Lint & V2.1 Unit Tests**:
   ```bash
   pnpm --filter @excursions/ui-kit --filter @excursions/web-shell --filter @excursions/mfe-tour-search --filter @excursions/mfe-live-pickup --filter @excursions/mfe-guide-checkin typecheck
   pnpm --filter @excursions/ui-kit --filter @excursions/web-shell --filter @excursions/mfe-tour-search --filter @excursions/mfe-live-pickup --filter @excursions/mfe-guide-checkin lint
   ./node_modules/.bin/vitest run apps/mfe-live-pickup apps/mfe-tour-search
   ```
   **Result**: Exit **0** — all 5 frontend packages passed `typecheck` and `lint`; Vitest passed **3 files, 10/10 tests** (`route-geometry.test.ts`, `pickup-assistant.test.ts`, `v2-1-ui.test.ts`). Note: full monorepo `pnpm -r typecheck` currently fails in backend `services/catalog-booking/src/catalog-booking.service.ts` (outside Antigravity ownership, active parallel edits); full pre-edit `vitest run` earlier passed **10 files, 43/43 tests**.
2. **Playwright V2.1 Track A E2E & `@axe-core/playwright`**:
   ```bash
   E2E_BASE_URL=http://127.0.0.1:6173 ./node_modules/.bin/playwright test --reporter=list
   ```
   **Result**: **4 passed (9.1s)** — verified F10 curved boat marker (`f10-boat-marker`), `f10-voyage-line`, `map-fallback-svg`, `prefers-reduced-motion: reduce` stripping `.ke-boat-ripple`, dark mode, `390px` & `1280px` zero horizontal overflow, and **0 serious/critical Axe violations** (including fixing Leaflet DivIcon `title`/`alt` accessible name).

## Next Step (Gate)
- Remaining API-wired **V2.1 Track B** work (`F10` server `/demo/sail` + `TripComplete` after 10x sail + recording, `F11` checkout phone consent wiring, Tourist `/account` & Incoming Call SSE preview, Guide `"Guests alerted"` + `"Wait 3 more minutes"`, and Admin `/admin/calls` live campaign console) is paused cleanly until OpenCode tags **`contracts-v2.1`**.
