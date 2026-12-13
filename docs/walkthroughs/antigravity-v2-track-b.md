# Antigravity Walkthrough — V2 Track B (`F1`–`F9` Contracts & Frontend Integration)

- **Branch**: `master` (based on `contracts-v2` at `4dcad63`)
- **API Mode Verified**: `VITE_API_MODE=mock` (contract-generated fixtures & stateful mock BFF; ready for `VITE_API_MODE=real` once backend V2 endpoints are verified)
- **Contract Integrity**: Zero edits to `/packages/contracts/`. Filed `CR-010` in `docs/contract-requests.md` for two unquoted colons in `packages/contracts/openapi.yaml` (lines 584 & 1459) during `openapi-typescript` generation.

## Objective
Implement and verify all V2 Track B capabilities (`F1`, `F2`, `F3`, `F5`, `F6`, `F7`, `F8`, `F9`) across the shared UI kit, shell, and three microfrontends against the approved `contracts-v2` tag while preserving zero horizontal overflow at `390px`, `0` serious/critical Axe violations across key screens, and clear `SIMULATION` / seeded-data disclosures.

## Capabilities Delivered
- **`contracts-v2` Sync & Client (`packages/ui-kit`)**:
  - Generated 2,931-line strict TypeScript API schema (`src/api/generated-openapi.ts`) and synced all 21 V2 JSON fixtures (`src/api/fixtures.generated.ts` via `scripts/sync-fixtures.mjs`).
  - Added typed V2 endpoints & stateful mock handlers in `src/api/client.ts` and `src/api/mock-server.ts`.
  - Updated `HealthChip` to interpret risk-score semantics (`0–35 GO`, `36–69 WATCH`, `>=70 AT_RISK`) and added `onJoinWaitlist` support on `TourCard`.
- **`F1` Tour Health Score & 48h Outlook (`apps/mfe-tour-search`)**:
  - Live Health chip on cards plus full 48h `WeatherSkyCard` forecast strip and factor breakdown in the tour detail modal.
- **`F2` Weather Guard Fallback Preference (`apps/mfe-tour-search`)**:
  - Checkout Step 3 preference selector (`RESCHEDULE` vs `REFUND`) with explicit copy that nothing changes without confirmation, pre-highlighting the traveller's chosen button on cancellation.
- **`F3` Decision Receipt & Hash-Chain Verification (`apps/mfe-tour-search`, `apps/web-shell`)**:
  - Guest cancellation alert `"View Decision Receipt"` modal and Admin Weather Ops `"Receipt (F3)"`, `"Verify Hash Chain (F3)"`, and `"Test Tamper Alert"` controls.
- **`F5` Read-Only AI Concierge (`apps/mfe-tour-search`)**:
  - Natural-language search bar (`search_tours`, `get_health_score`) displaying tool-call trace, read-only guarantee (`READ-ONLY · NEVER BOOKS`), and `SIMULATION` badge.
- **`F6` Smart Waitlist & Recovery Dashboard (`apps/mfe-tour-search`, `apps/web-shell`)**:
  - `"Join Waitlist"` on sold-out departures, expiring waitlist offers card (`Accept Offer` / `Decline`), and Admin `RecoveryStat` cards (`81.5%` retained, `14` seats refilled, `₹22,400` avoided, explicitly tagged `SEEDED DEMO METRICS`).
- **`F7` Guide No-Show Replacement (`apps/web-shell`, `apps/mfe-guide-checkin`)**:
  - Replacement-guide match cards (`Meera Pillai 92% match`, `Jean Dubois 84% match`) with admin `"Approve Replacement"` action and guide roster handoff notice.
- **`F8` Offline-First Guide Check-In (`apps/mfe-guide-checkin`)**:
  - Ed25519 keyId indicator, offline verification mode (`Simulate Offline Mode` / browser `offline` event), `localStorage` scan queue counter (`Queued: N`), and batch `/checkins/sync` flush (`CheckinSyncRequest` with `deviceId` and `entries`).
- **`F9` Share Live Pickup (`apps/mfe-tour-search`, `apps/web-shell`)**:
  - `"Share"` action on confirmed QR passes generating a 45-minute read-only share URL, plus chromeless `/share/:token` viewer (`share-valid-card` vs `410 SHARE_LINK_EXPIRED` `share-expired-card`).

## Files Changed (Antigravity Owned)
- `packages/ui-kit/src/api/generated-openapi.ts`, `fixtures.generated.ts`, `client.ts`, `mock-server.ts`, `scripts/sync-fixtures.mjs`, `src/components.tsx`
- `apps/mfe-tour-search/src/TourSearchApp.tsx`
- `apps/mfe-guide-checkin/src/GuideCheckinApp.tsx`
- `apps/web-shell/src/AdminOpsViews.tsx`, `src/App.tsx`
- `tests/e2e/workflows.spec.ts`
- `docs/contract-requests.md` (`CR-010`), `docs/screenshots/*.png`, `docs/recordings/wf1-walkthrough.webm`, `docs/task-list.md`, `docs/submission/final-checklist.md`

## Commands Run & Real Results
1. Isolated Vite Preview + Playwright V2 E2E & `@axe-core/playwright` audit (with localhost preview URLs built into `apps/web-shell`):
   ```bash
   E2E_BASE_URL=http://127.0.0.1:6173 ./node_modules/.bin/playwright test --reporter=list
   ```
   **Result**: **4 passed (13.4s)** — all assertions across Workflows 1–4 (`F1`–`F9`), `390px` & `1280px` zero horizontal overflow, dark mode, RBAC guard, share link valid + expired states, offline guide check-in -> queue -> batch sync, and F7 replacement approval passed with `0` serious or critical Axe violations.
2. Final default-config `web-shell` rebuild, full workspace typecheck, lint, and unit suite:
   ```bash
   VITE_API_MODE=mock pnpm --filter @excursions/web-shell build && \
   pnpm -r --if-present typecheck && \
   pnpm -r --if-present lint && \
   pnpm test
   ```
   **Result**: Exit code **0** — all 12 workspace packages typechecked & linted cleanly; `vitest run` reported **Test Files 8 passed (8), Tests 33 passed (33)**.

## Screenshots Verified
Captured in `docs/screenshots/` and visually inspected:
- `wf1-search.png` (`F5` Concierge + `F1` Health chip + `F6` Waitlist offer), `wf1-mobile-390.png`, `v2-discovery-mobile.png`, `v2-detail-desktop.png` (`F1` 48h outlook), `v2-checkout-desktop.png` (`F2` Weather Guard), `wf1-qr-ticket.png`, `v2-boarding-pass.png`, `v2-share-expired.png` (`F9` 410 state)
- `wf2-pickup-map.png`, `v2-live-pickup-f4.png`, `v2-dark-mode.png`, `wf2-map-fallback.png`, `v2-live-pickup-mobile.png`
- `wf3-admin-weather.png` (`F6` Recovery Dashboard + `F3` SHA-256 chain check), `v2-admin-alerts-f7.png` (`F7` Replacement approval), `wf3-cancellation-notice.png`, `wf3-one-tap-rescheduled.png`
- `wf4-guide-gate.png` (`F8` Ed25519 + sync result), `v2-guide-mobile.png`

## Known Issues / Pending Live Switch
- Lighthouse CLI is not installed in the workspace/container, so automated Lighthouse scores were not run (Axe accessibility audit ran instead with 0 serious/critical violations).
- All Playwright E2E flows above verified `VITE_API_MODE=mock`; live `VITE_API_MODE=real` browser verification remains gated on backend V2 deployment & explicit user instruction to switch.
