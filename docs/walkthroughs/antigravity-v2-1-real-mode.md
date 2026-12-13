# Antigravity Walkthrough — V2.1 Contracts Sync & Real-Mode Verification

## Objective
1. Sync frontend OpenAPI generated types (`packages/ui-kit/src/api/generated-openapi.ts`) and 17 contract fixtures (`packages/ui-kit/src/api/fixtures.generated.ts`) against official tagged `contracts-v2.1` (`56c5bbf`), updating `client.ts`, `mock-server.ts`, `LivePickupApp.tsx`, and `App.tsx` with zero edits to `/packages/contracts/`.
2. Rebuild all 4 owned frontend containers (`web-shell` `:5173`, `mfe-tour-search` `:5174`, `mfe-live-pickup` `:5175`, `mfe-guide-checkin` `:5176`) in `VITE_API_MODE=real` and verify live end-to-end execution against the running BFF (`http://localhost:3000/api/v1`) and backend microservices.

## Files Changed
- `packages/ui-kit/src/api/generated-openapi.ts` — regenerated from Stage 0c `contracts-v2.1` OpenAPI spec (V2.1 schemas including `DepartureRoute`, `DepartureTrip`, `VoicePreferences`, `VoiceCampaignDetail`, `GuideCallResponse`, `GuideAlertsSummary`, `WaitGraceResponse`, `DemoSailResponse`, `TriggerArrivalCallsResponse`)
- `packages/ui-kit/scripts/sync-fixtures.mjs` & `packages/ui-kit/src/api/fixtures.generated.ts` — synced 17 V2.1 fixtures alongside V1/V2 fixtures
- `packages/ui-kit/src/api/client.ts` & `packages/ui-kit/src/api/mock-server.ts` — aligned `getDepartureRoute`, `getDepartureTrip`, `PUT /me/voice-consent`, `triggerArrivalCalls`, `listVoiceCampaigns`, `retryFailedVoiceCalls`, `getGuideAlertsSummary`, `grantWaitGrace`, `respondToVoiceCall`; omitted empty/null `phoneE164` on `POST /bookings` and `PUT /me/voice-consent` so strict backend E.164 Zod validation succeeds without phone input
- `apps/mfe-tour-search/src/TourSearchApp.tsx` — passed `phoneE164: phoneCheck.e164 ?? undefined`
- `apps/mfe-live-pickup/src/LivePickupApp.tsx` — integrated `api.getDepartureRoute(departureId)` into `buildRouteProfile` with clean fallback on 404
- `apps/web-shell/src/App.tsx` — omitted `phoneE164` when empty on `/account`, used canonical V2.1 stop UUID on Demo Control Panel, and skipped `/api/v1/notifications` polling for `GUIDE` sessions (`BFF @Roles('TOURIST', 'ADMIN')`)

## Commands Run & Observed Results

### 1. Live Real-Mode Docker Rebuild & Verification (`http://localhost:5173` -> `http://localhost:3000/api/v1`)
```bash
docker compose up -d --build --no-deps web-shell mfe-tour-search mfe-live-pickup mfe-guide-checkin
docker compose up -d --build --no-deps web-shell
env -u http_proxy -u https_proxy -u HTTP_PROXY -u HTTPS_PROXY node /tmp/verify-real-mode.mjs
```
Observed output (exit code `0`, `Page Errors: 0`):
- `[PASS] 0. Demo reset-cli :: {"seededAt":"2026-12-13T07:32:38.095Z","tours":3,"departures":5,"bookings":2}`
- `[PASS] 1. Tourist login & live Explore Tours`
- `[PASS] 2. F5 AI Concierge live response :: SIMULATION READ-ONLY · NEVER BOOKS Dismiss Found 1 tour(s) matching your filters.`
- `[PASS] 3. Tour Detail modal + F1 48h weather outlook`
- `[PASS] 4. Workflow 1 Checkout -> Live QR Ticket`
- `[PASS] 5. Live Pickup + F10 GeoJSON route + F4 pickup readiness`
- `[PASS] 6. Guide Check-In against live BFF`
- `[PASS] 7. Admin Weather Ops + F6 Recovery + F3 Hash Chain :: SHA-256 Hash Chain Verified`
- `[PASS] 8. F11 Admin Call Campaigns live BFF view`
- `[PASS] 8b. Admin Legacy CSV view live BFF`
- `[PASS] 9. Workflow 3 Live Inject RAIN -> Tourist 1-Tap Reschedule`

Live screenshots inspected via `read_file`:
- `docs/screenshots/real-live-wf1-ticket.png` (`Postgres Live` / `LIVE BFF`, QR ticket issued by live BFF)
- `docs/screenshots/real-live-pickup.png` (Leaflet Alleppey canal tiles + `f10-voyage-line` + F4 "Leave in 2 min")
- `docs/screenshots/real-live-guide.png` (Ed25519 key status + live invalid QR check + `Guests Alerted (F11)`)
- `docs/screenshots/real-live-weather-ops.png` (`SIMULATION · deterministic-sim-v1`, F6 Recovery, F3 Hash Chain)
- `docs/screenshots/real-live-admin-calls.png` (`Automated Arrival Call Blast Console` empty state)
- `docs/screenshots/real-live-legacy.png` (`Legacy Java Office · CSV Import & Dead-Letter Log`)
- `docs/screenshots/real-live-cancellation.png` (`Redis Cache HIT`, Weather Cancellation card + 1-tap `Reschedule to 06:32 PM` + `Refund ₹1850`)

### 2. Post-Edit Regression Check (`VITE_API_MODE=mock` + Unit + Typecheck + Lint)
```bash
pnpm --filter ./packages/ui-kit build && pnpm --filter ./apps/mfe-tour-search build && pnpm --filter ./apps/mfe-live-pickup build && pnpm --filter ./apps/mfe-guide-checkin build && pnpm --filter ./apps/web-shell build
pnpm --filter ./packages/ui-kit typecheck && pnpm --filter ./apps/web-shell typecheck && pnpm --filter ./apps/mfe-tour-search typecheck && pnpm --filter ./apps/mfe-live-pickup typecheck && pnpm --filter ./apps/mfe-guide-checkin typecheck
pnpm --filter ./packages/ui-kit lint && pnpm --filter ./apps/web-shell lint && pnpm --filter ./apps/mfe-tour-search lint && pnpm --filter ./apps/mfe-live-pickup lint && pnpm --filter ./apps/mfe-guide-checkin lint
pnpm exec vitest run apps/mfe-live-pickup apps/mfe-tour-search
E2E_BASE_URL=http://127.0.0.1:6173 pnpm exec playwright test tests/e2e/workflows.spec.ts --reporter=list
```
Observed results:
- Builds, `tsc --noEmit`, and `lint` across all 5 owned packages/apps: exited `0`.
- Vitest: `Test Files 3 passed (3), Tests 10 passed (10)`.
- Playwright + `@axe-core/playwright` (`VITE_API_MODE=mock`): `5 passed (15.0s)` with `0` serious/critical Axe violations and `docs/recordings/v2-1-sail-and-calls.webm` + `docs/recordings/wf1-walkthrough.webm`.

## Known Issues Observed in Live Stack
- Running backend `POST /api/v1/admin/demo/reset-cli` (or `RESET_DEMO`) clears `departures` without re-seeding V2.1 `departure_routes` in `tracking-ops`, causing live `GET /api/v1/departures/44444444-4444-4444-8444-444444444401/route`, `POST /api/v1/demo/sail`, and `POST /api/v1/demo/trigger-arrival-calls` to return HTTP `404 Route not found for departure` until V2.1 route seeds are re-applied in backend/Postgres. Frontend degrades safely to `routeWaypoints` and empty Call Campaigns view with zero uncaught errors.
- Manual voice-over demo narration (`ffmpeg` mic recording) remains a manual user step; mock Playwright flow recordings exist in `docs/recordings/` alongside `docs/submission/demo-narrated.mp4`.
