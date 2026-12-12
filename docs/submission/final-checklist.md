# Final Submission Verification Checklist

Every item is marked strictly based on observed execution in this session:

| Item | Status | Evidence / Notes |
|---|---|---|
| Phase 0 planning docs (`AGENTS.md`, `architecture.md`, `implementation-plan.md`, `task-list.md`, `technical-decisions.md`) | **VERIFIED** | Written in `/home/zeraphynx/Projects/excursions-platform` |
| Frozen contracts (`openapi-bff.yaml`, `events.schema.json`, `data-model.md`) | **VERIFIED** | 6 domain events, BFF OpenAPI, ER diagram |
| Monorepo `typecheck`, `lint`, `build` (12 workspace packages incl. 3 Vite MFEs) | **VERIFIED** | `pnpm typecheck && pnpm lint && pnpm build` exited `0` (`web-shell` CSS `30.02 kB` includes MFE utilities) |
| Java Legacy Office compilation & HTTP smoke test | **VERIFIED** | `javac` compiled `LegacyOfficeServer.java`; live `/health` & `POST /export-batch` generated 3-row CSV |
| Deterministic Vitest suite (`pnpm test`) | **VERIFIED** | 6 files, **15/15 tests passed** (Lua concurrency/comp, `Idempotency-Key` replay, QR sig/expiry/wrong-dep/replay, `TrackingOpsService` check-in & 30m missing-guide alert, Weather risk/`SIMULATION`/OpenRouter tool loop/admin override, alternatives, CSV SHA-256/`external_ref`/DLQ, BFF demo triggers/rate-limit/RBAC) |
| `make up` / Docker Compose boot + Postgres/Mongo/Redis/Redpanda health | **NOT VERIFIED** | Docker & Docker Compose unavailable in sandbox (`no docker.sock`) |
| `make demo` end-to-end live DB/Redpanda seed & live SSE/Leaflet browser test | **NOT VERIFIED** | Requires Docker Compose stack |
| Playwright E2E (`tests/e2e/workflows.spec.ts`) | **NOT VERIFIED** | Authored; requires Docker Compose stack + Chromium binary |
| Screen-recorded demo video | **NOT VERIFIED** | Manual steps & synced voice script provided in `README.md` and `docs/submission/voice-script.md` |
| Submission Pack (`README.md`, 5 diagrams, 12-slide PPT outline, 3–4 min voice script, per-slice walkthroughs) | **VERIFIED** | Authored in `README.md`, `docs/architecture.md`, `docs/submission/`, `docs/walkthroughs/slice-0..7.md` |
| Stage 1 Compose profiles (`cdc` Debezium, `monitoring` Prometheus/Grafana) + Grafana dashboard JSON | **VERIFIED (config only)** | `make profiles-check`: default + cdc+monitoring OK; dashboard/connector JSON parse. Containers NOT built/run (daemon denied) |
| Stage 1 migrations / SQL seed / Redis warm-up / Mongo TTL | **VERIFIED (static)** | `001` verbatim schema, `002` additive tables, seed greps, warm-up pure-fn OK, TTL indexes present. SQL execution NOT VERIFIED (no Postgres on host) |
| Stage 1 GPS simulator (`tools/gps-simulator`) | **VERIFIED** | 6/6 interpolation tests; CLI cadence 02.182Z→05.188Z→08.192Z (~3s). Redpanda publish NOT VERIFIED (no broker) |
| Stage 1 Java office (`legacy/java-booking-office`) | **VERIFIED (host run)** | `javac --release 17` OK; export 5 rows; malformed import valid=1/invalid=4 correct reasons. Docker image NOT built |
| Stage 1 legacy-sync processed/failed moves + errors CSV | **VERIFIED (unit)** | Tests 4/4 incl. tmp-dir processed/ move. Live-DB poll NOT VERIFIED |
| Stage 1 missing-guide job placement | **VERIFIED (doc + code read)** | Stays in tracking-ops (`infra/jobs/README.md`, CR-007); idempotent flag + virtual clock |
| Stage 1 CI (integration/Semgrep/Trivy-image/CodeQL) | **NOT VERIFIED (execution)** | Structural check only; actionlint unavailable; no GH runner here |
| Stage 1 `make up`/`make seed`×2/`make demo` live | **NOT VERIFIED** | Docker daemon socket denied + disk 100% on authoring host (CR-006) |
| Screenshots from the real app | **NOT VERIFIED** | Require a running stack/browser; none fabricated |
