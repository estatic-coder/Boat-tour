# Antigravity Walkthrough — V2.1 Complete (`F10` Boat Journey Animation + `F11` Arrival Call Blast)

- **Branch**: `master` (implemented under documented **CR-011** assumptions without modifying `/packages/contracts/`; awaits OpenCode Stage 0c `contracts-v2.1` tag to sync OpenAPI types)
- **API Mode Verified**: `VITE_API_MODE=mock`
- **Voice Provider Mode Shown**: `MOCK` (`SIMULATION` — zero false `LIVE` claims)

## Objective
Complete all remaining **V2.1 (`F10` + `F11`)** flows end-to-end across `@excursions/ui-kit`, `@excursions/web-shell`, `@excursions/mfe-tour-search`, `@excursions/mfe-live-pickup`, `@excursions/mfe-guide-checkin`, Playwright E2E, and `@axe-core/playwright`.

## Capabilities Delivered
- **`F10` Curved Waterway Boat Sail & Completion**:
  - `MockServer.startSail(departureId, speed)` ticks along curved Alleppey canal coordinates (`1x / 5x / 10x`), updating `VoyageProgressLine` % & completed stop checkmarks (`✓`), animating the rotated SVG boat hull + wake + ripple at 60 fps (`requestAnimationFrame`), panning smoothly (`Following Boat` / `Recenter Boat`), auto-triggering arrival calls at `<=5 min` ETA, and resolving to `TripCompleteScreen` (`Phase: COMPLETED`) with duration, distance, stops visited, and 1–5 star rating.
  - `MapFallback` SVG water canvas & dynamic `prefers-reduced-motion: reduce` support (verified `.ke-boat-ripple` count `0`).
- **`F11` Arrival Call Blast (Tourist, Guide, Admin, Demo)**:
  - **Tourist Checkout & Account**: Optional `PhoneConsentField` (`+91`/`+1`/... dial code, E.164 validation, native-script preferred language, **unchecked-by-default** opt-in checkbox; booking succeeds without phone) + `/account` preference save.
  - **In-App `IncomingCallModal`**: Fires when tourist is opted in and arrival calls run, visibly labelled `SIMULATION · VOICE PREVIEW`, showing localized TTS script transcript and keypad `"1: I'm coming"` / `"2: I need more time"` buttons; dismisses into Notifications on missed call.
  - **Guide `"Guests Alerted (F11)"`**: Displays `Answered`, `Coming (1)`, `Need Time (2)`, `Not Reached` counters plus guests who pressed `2` (`Kavya Menon · +91*****7821`, strictly masked) and `"Wait 3 more minutes"` action.
  - **Admin `"Call Campaigns"` Console (`/admin/calls`, RBAC-guarded)**: Summary KPI tiles, completion progress bar, `"Retry failed"` action, localized template preview (`EN / ML / HI / FR`), `MOCK · SIMULATION` badge, and live table covering `QUEUED`, `RINGING`, `ANSWERED`, `NO_ANSWER`, `BUSY`, `FAILED`, `OPTED_OUT`, `SKIPPED_NO_CONSENT`, and `SKIPPED_QUIET_HOURS` with masked phones only.
  - **Demo Control Panel**: Added `"Start boat sail"` (`1x/5x/10x`) and `"Trigger arrival calls"` buttons + integrated both into the Story Stepper (`7` steps).

## Files Changed (Antigravity Owned)
- `packages/ui-kit/src/api/v2-1-types.ts`, `mock-server.ts`, `client.ts`, `components.tsx` (forwarded `Card` DOM props), `index.tsx`
- `apps/mfe-tour-search/src/TourSearchApp.tsx` (`PhoneConsentField` in checkout + `aria-label` WCAG 2.5.3 fix)
- `apps/mfe-live-pickup/src/LivePickupApp.tsx` (live `VoyageProgressLine` sync during 10x sail)
- `apps/mfe-guide-checkin/src/GuideCheckinApp.tsx` (`Guests Alerted (F11)` + `Wait 3 more minutes`)
- `apps/web-shell/src/AdminOpsViews.tsx` (`Call Campaigns` tab) & `src/App.tsx` (`/admin/calls`, `/account` voice settings, `IncomingCallModal`, Demo sail/calls + Story Stepper)
- `tests/e2e/workflows.spec.ts`, `docs/screenshots/f10-*.png`, `docs/screenshots/f11-*.png`, `docs/recordings/v2-1-sail-and-calls.webm`

## Commands Run & Real Results
1. **Playwright V2.1 E2E & `@axe-core/playwright` (`VITE_API_MODE=mock`)**:
   ```bash
   E2E_BASE_URL=http://127.0.0.1:6173 ./node_modules/.bin/playwright test --reporter=list
   ```
   **Result**: **5 passed (14.7s)** — verified Workflows 1–4 plus `V2.1 F10 10x Curved Sail + F11 Arrival Call Blast + RBAC + Axe + Video`, recording `docs/recordings/v2-1-sail-and-calls.webm` (`1.9 MB`), capturing `f10-boarding.png`, `f10-approaching.png` (`58%` live progress), `f10-arrived.png`, `f10-completed-trip.png`, `f11-admin-campaigns.png`, `f11-guide-alerts.png`, `f11-incoming-call.png`, with **0 serious/critical Axe violations** across all audited views.
2. **Default `web-shell` Build, Frontend Typecheck, Lint & Unit Tests**:
   ```bash
   VITE_API_MODE=mock pnpm --filter @excursions/web-shell build && \
   pnpm --filter @excursions/ui-kit --filter @excursions/web-shell --filter @excursions/mfe-tour-search --filter @excursions/mfe-live-pickup --filter @excursions/mfe-guide-checkin typecheck && \
   pnpm --filter @excursions/ui-kit --filter @excursions/web-shell --filter @excursions/mfe-tour-search --filter @excursions/mfe-live-pickup --filter @excursions/mfe-guide-checkin lint && \
   ./node_modules/.bin/vitest run apps/mfe-live-pickup apps/mfe-tour-search
   ```
   **Result**: Exit **0** — all 5 frontend packages compiled/typechecked/linted cleanly and Vitest passed **3 files, 10/10 tests**.

## Pending Downstream Sync
- Once OpenCode cuts Stage 0c (`contracts-v2.1` tag), re-run `openapi-typescript` & `sync-fixtures.mjs` to replace `v2-1-types.ts` CR-011 assumptions with generated OpenAPI types and JSON fixtures, and verify in `VITE_API_MODE=real` when instructed.
