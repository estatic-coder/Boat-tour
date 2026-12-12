# Final Submission Verification Checklist

Every item is marked strictly based on observed execution in this session:

| Item | Status | Evidence / Notes |
|---|---|---|
| Phase 0 planning docs (`AGENTS.md`, `architecture.md`, `implementation-plan.md`, `task-list.md`, `technical-decisions.md`) | **VERIFIED** | Written in `/home/zeraphynx/Projects/excursions-platform` |
| Frozen contracts (`openapi-bff.yaml`, `events.schema.json`, `data-model.md`) | **VERIFIED** | 6 domain events, BFF OpenAPI, ER diagram |
| Monorepo `typecheck`, `lint`, `build` (12 workspace packages incl. 3 Vite MFEs) | **VERIFIED** | `pnpm typecheck && pnpm lint && pnpm build` exited `0` |
| Java Legacy Office compilation (`javac`) | **VERIFIED** | `javac -d services/legacy-java-office/out .../LegacyOfficeServer.java` exited `0` |
| Deterministic Vitest suite (Lua concurrency/comp, QR sig/expiry/replay, Weather risk/SIMULATION/recommend-only, alternatives, CSV SHA-256/DLQ, RBAC) | **VERIFIED** | `pnpm test` (`vitest run`): 4 files, 8/8 tests passed |
| `make up` / Docker Compose boot + Postgres/Mongo/Redis/Redpanda health | **NOT VERIFIED** | Docker & Docker Compose unavailable in sandbox (`no docker.sock`) |
| `make demo` end-to-end live DB/Redpanda seed & live SSE/Leaflet browser test | **NOT VERIFIED** | Requires Docker Compose stack |
| Playwright E2E (`tests/e2e/workflows.spec.ts`) | **NOT VERIFIED** | Authored; requires Docker Compose stack + Chromium binary |
| Screen-recorded demo video | **NOT VERIFIED** | Manual steps & synced voice script provided in `README.md` and `docs/submission/voice-script.md` |
| Submission Pack (`README.md`, 5 diagrams, 12-slide PPT outline, 3–4 min voice script) | **VERIFIED** | Authored in `README.md`, `docs/architecture.md`, `docs/submission/` |
