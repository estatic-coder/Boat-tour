# Slice 0–5 & 7 Engineering Walkthroughs

*(Note: Because Docker Engine / Postgres / Redis / Redpanda / Chromium were unavailable in the authoring sandbox, each slice's code, TypeScript types, Vite Module Federation builds, Java compilation, and deterministic Vitest unit/domain suites were verified here; live Docker Compose runtime & Playwright execution remain pending on a Docker-enabled host.)*

## Slice 0 — Walking Skeleton
- **Objective**: Monorepo, Compose topology, `Makefile`, Postgres/Mongo/Redis init + Kerala seed, BFF + `catalog-booking`, `web-shell` + `mfe-tour-search` + Demo Control Panel.
- **Files**: `package.json`, `pnpm-workspace.yaml`, `docker-compose.yml`, `Makefile`, `infra/postgres/init.sql`, `infra/mongo/init.js`, `packages/shared-types`, `packages/observability`, `packages/ui-kit`, `services/catalog-booking/src/seed.ts`, `apps/bff`, `apps/web-shell`, `apps/mfe-tour-search`.
- **Commands & Results**: `pnpm typecheck`, `pnpm lint`, `pnpm build` all exited `0`. `make up` / `make demo` NOT VERIFIED (no Docker in sandbox).

## Slice 1 — Book & QR Pass (Workflow 1)
- **Objective**: Same-day & language search, atomic Redis Lua seat decrement + compensation, idempotent mock payment, HMAC-SHA256 QR pass, transactional outbox → Redpanda.
- **Files**: `services/catalog-booking/src/redis-seats.ts`, `catalog-booking.service.ts`, `packages/observability/src/qr.ts`, `messaging.ts`, `apps/mfe-tour-search/src/TourSearchApp.tsx`.
- **Commands & Results**: `services/catalog-booking/test/booking.test.ts` passed (4/4 tests: final-seat concurrency race via Lua mock, payment failure seat compensation, HMAC QR signature/expiry/wrong-departure/replay, alternative matching).

## Slice 2 — Live Pickup Map (Workflow 2)
- **Objective**: 3 s Kerala route GPS simulator, Mongo `gps_logs` + Redis latest cache, BFF SSE stream, Leaflet map + tile-error fallback, 3 statuses (`Not started` / `En route` / `Arrived`).
- **Files**: `services/tracking-ops/src/tracking-ops.service.ts`, `apps/bff/src/bff.controller.ts`, `apps/mfe-live-pickup/src/LivePickupApp.tsx`.
- **Commands & Results**: `apps/mfe-live-pickup` `tsc --noEmit` & `vite build` exited `0` (produced `remoteEntry.js`). Live SSE & browser map visual verification NOT VERIFIED (no Docker/Chromium).

## Slice 3 — Weather AI & One-Tap Swap (Workflow 3)
- **Objective**: Open-Meteo (+ marine) with fixture fallback, deterministic risk engine, 5-tool Gemini/OpenRouter + labelled `SIMULATION` agent, `ai_decisions` audit persistence, cancellation alert & 1-tap reschedule/refund.
- **Files**: `services/weather-ai/src/risk-engine.ts`, `weather-provider.ts`, `ai-agent.ts`, `weather-ai.service.ts`, `apps/web-shell/src/AdminOpsViews.tsx`.
- **Commands & Results**: `services/weather-ai/test/weather.test.ts` passed (2/2 tests: hard BOAT squall auto-cancel, moderate Munnar mist recommend-only, `policyAutoCancel=false` guard).

## Slice 4 — Guide Check-In & Missing-Guide Alert (Workflow 4)
- **Objective**: `mfe-guide-checkin` manifest + single-use QR verifier, 30-min missing-guide alert with accelerated Redis clock, admin alerts & audit log.
- **Files**: `apps/mfe-guide-checkin/src/GuideCheckinApp.tsx`, `services/tracking-ops/src/tracking-ops.service.ts`.
- **Commands & Results**: QR tampering/expiry/wrong-departure/replay verified in `booking.test.ts`; `mfe-guide-checkin` built cleanly.

## Slice 5 — Legacy Java Office & CSV Sync (Workflow 5)
- **Objective**: Standalone Java booking office HTTP/CSV exporter + `legacy-sync` poller (SHA-256 checksum guard, `external_ref` upsert, `legacy_dead_letters`, reconciled CSV export).
- **Files**: `services/legacy-java-office/src/LegacyOfficeServer.java`, `services/legacy-sync/src/csv-parser.ts`, `legacy-sync.service.ts`, `legacy-io/samples/sample_java_export.csv`.
- **Commands & Results**: `javac` compiled `LegacyOfficeServer.java`; `services/legacy-sync/test/csv.test.ts` passed (1/1 test: SHA-256 stability + dead-letter separation).

## Slice 6 & 7 — Hardening & Submission Pack
- **Objective**: RBAC tests, CI workflow, Playwright E2E spec, README, 12-slide PPT outline, 3–4 min voice script, final checklist.
- **Files**: `apps/bff/test/auth.test.ts`, `tests/e2e/workflows.spec.ts`, `.github/workflows/ci.yml`, `README.md`, `docs/submission/*`.
- **Commands & Results**: `apps/bff/test/auth.test.ts` passed (1/1 RBAC guard test). Playwright E2E, Compose stack, and screen recording remain NOT VERIFIED in sandbox.
