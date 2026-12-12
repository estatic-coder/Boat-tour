# Task List — Project #07

Status legend: `[x]` Done (code/unit verified) · `[!]` Pending Docker Host Verification

## Phase 0: Plan & Contracts
- [x] Inspect workspace and local runtime environment
- [x] Create `AGENTS.md`, `docs/architecture.md`, `docs/technical-decisions.md`, `docs/implementation-plan.md`, `docs/task-list.md`
- [x] Create `docs/contracts/openapi-bff.yaml`, `events.schema.json`, `data-model.md`
- [x] User approval + 12-hour scope cuts + OpenRouter Gemini adapter confirmation

## Slice 0–5: Implementation (P0 + Demo-Critical P1)
- [x] Workspace, `Makefile`, `docker-compose.yml`, `.env.example`, Postgres/Mongo init SQL/JS
- [x] `packages/shared-types`, `packages/observability` (logger, outbox relay, idempotent consumer, HMAC QR), `packages/ui-kit`
- [x] `services/catalog-booking` (seed, Redis cache, Lua atomic seats + compensation, payment, QR, outbox, alternatives, 1-tap rebook/refund)
- [x] `services/tracking-ops` (3s GPS simulator, Mongo `gps_logs`, Redis latest, QR check-in replay protection, 30-min missing-guide alert + accelerated clock)
- [x] `services/weather-ai` (Open-Meteo + marine + fixtures, deterministic risk engine, Gemini/OpenRouter + labelled `SIMULATION` 5-tool agent, `ai_decisions`, override)
- [x] `services/legacy-java-office` + `services/legacy-sync` (Java CSV export, SHA-256 dedupe, `external_ref` upsert, `legacy_dead_letters`, manifest CSV export)
- [x] `apps/bff` (JWT, RBAC, rate-limit, CORS, SSE pickup stream, Demo Control Panel routes)
- [x] `apps/web-shell` + `apps/mfe-tour-search` + `apps/mfe-live-pickup` + `apps/mfe-guide-checkin` (Vite Module Federation)
- [!] Run `make up && make demo` on Docker-enabled host (blocked in sandbox: no Docker)

## Slice 6–7: Verification & Submission Pack
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm build` (12/12 packages), `javac` compilation
- [x] Deterministic Vitest unit/domain suite (`pnpm test`: 4 files, 8 tests passed)
- [x] `.github/workflows/ci.yml` + `tests/e2e/workflows.spec.ts` (Playwright authored)
- [x] `README.md`, 5 Mermaid diagrams, 12-slide PPT outline, 3–4 min synced voice script, `docs/submission/final-checklist.md`, `docs/walkthroughs/slices-0-to-7.md`
- [!] Run Playwright E2E + record 3-minute demo video on Docker-enabled host
