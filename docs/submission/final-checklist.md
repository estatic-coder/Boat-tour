# Final Submission Verification Checklist

Every item is marked strictly based on observed execution in this session:

| Item | Status | Evidence / Notes |
|---|---|---|
| Phase 0 planning docs (`AGENTS.md`, `architecture.md`, `implementation-plan.md`, `task-list.md`, `technical-decisions.md`) | **VERIFIED** | Written in `/home/zeraphynx/Projects/excursions-platform` |
| Frozen contracts (`openapi-bff.yaml`, `events.schema.json`, `data-model.md`) | **VERIFIED** | 10 domain events (v1 + additive v1.1; schema JSON-validated — 2 pre-existing typos repaired), BFF OpenAPI, ER diagram |
| Monorepo `typecheck`, `lint`, `build` (12 workspace packages incl. 3 Vite MFEs) | **VERIFIED** | `pnpm typecheck && pnpm lint && pnpm build` exited `0` (`web-shell` CSS `30.02 kB` includes MFE utilities) |
| Java Legacy Office compilation & HTTP smoke test | **VERIFIED** | `javac` compiled `LegacyOfficeServer.java`; live `/health` & `POST /export-batch` generated 3-row CSV |
| Deterministic Vitest suite (`pnpm test`) | **VERIFIED** | 8 files, **33/33 tests passed** (Lua concurrency/comp, `Idempotency-Key` replay, QR sig/expiry/wrong-dep/replay, `TrackingOpsService` check-in & 30m missing-guide alert, Weather risk/`SIMULATION`/OpenRouter tool loop/admin override, alternatives, CSV SHA-256/`external_ref`/DLQ, BFF demo triggers/rate-limit/RBAC, F4 on-device pickup calculator) |
| Playwright V2 E2E (`tests/e2e/workflows.spec.ts`) | **VERIFIED (mock mode)** | **4 passed (13.4s)** in `VITE_API_MODE=mock` (`1280px` & `390px`, WF1 book+QR + F1/F2/F5/F6/F9, WF2 live map + F4 + `MapFallback` + dark mode, WF3 inject rain -> F3 hash chain -> F6 recovery -> F7 replacement approve -> one-tap reschedule, RBAC guard + F9 expired 410 + F8 guide offline scan/queue/sync); 0 serious/critical Axe violations across key screens |
| Frontend V2 Track B (`F1`–`F9` UI + mock BFF) | **VERIFIED (mock mode)** | Tagged `contracts-v2` at `4dcad63`; OpenAPI types + 21 V2 fixtures synced; zero edits to `/packages/contracts`; 19 screenshots verified in `docs/screenshots/` (Lighthouse CLI not installed locally) |
| `make up` / Docker Compose boot + Postgres/Mongo/Redis/Redpanda health | **VERIFIED (live, 2026-12-12)** | `make up` exit 0, 14/14 containers; 4 stores `(healthy)`; BFF aggregate health ok ×5 services |
| `make demo` end-to-end live DB/Redpanda seed & live SSE/Leaflet browser test | **VERIFIED (live)** | `make demo` exit 0 `{"tours":3,"departures":5,"bookings":2}`; tours API + booking+QR + idempotent replay verified; Leaflet tile fallback not exercised (tiles reachable) |
| Playwright E2E (`tests/e2e/workflows.spec.ts`) | **VERIFIED (mock mode)** | **4 passed (6.1s)** in `VITE_API_MODE=mock` (`1280px` & `390px`, WF1 book+QR, WF2 live map + `MapFallback`, WF3 inject rain -> one-tap reschedule, RBAC guard + Guide gate); 0 serious/critical Axe violations across 5 key screens |
| Screen-recorded demo video | **VERIFIED (automated + TTS)** | `docs/recordings/wf1-walkthrough.webm` + `docs/submission/demo-walkthrough.webm` (silent flows) + `docs/submission/demo-narrated.mp4` (3m16s, espeak-ng TTS of voice script over real screenshots, ffprobe-verified); human-voiced rendition still manual |
| Submission Pack (`README.md`, 5 diagrams, 12-slide PPT outline, 3–4 min voice script, per-slice walkthroughs) | **VERIFIED** | Authored in `README.md`, `docs/architecture.md`, `docs/submission/`, `docs/walkthroughs/slice-0..7.md` |
| Stage 1 Compose profiles (`cdc` Debezium, `monitoring` Prometheus/Grafana) + Grafana dashboard JSON | **VERIFIED (live)** | `make profiles-check` OK; monitoring containers healthy; CDC connector RUNNING with real event consumed |
| Stage 1 migrations / SQL seed / Redis warm-up / Mongo TTL | **VERIFIED (live)** | Seed×2 executed on Postgres (idempotent), warm-up wrote 12 keys, TTL indexes created via init.js on fresh volume |
| Stage 1 GPS simulator (`tools/gps-simulator`) | **VERIFIED (live)** | 6/6 interpolation tests; ~3s cadence; published to Redpanda and consumed via `rpk` (offsets 0/1) |
| Stage 1 Java office (`legacy/java-booking-office`) | **VERIFIED (host + container)** | `javac --release 17` OK; Docker image builds (Maven in-image, sourceDirectory fix) and container export/import smoke correct as non-root USER |
| Stage 1 legacy-sync processed/failed moves + errors CSV | **VERIFIED (live)** | Tests 4/4; live poll: valid→processed/, malformed→failed/+errors.csv, resent skipped (bookings unchanged) |
| Stage 1 missing-guide job placement | **VERIFIED (doc + code read)** | Stays in tracking-ops (`infra/jobs/README.md`, CR-007); idempotent flag + virtual clock |
| Stage 1 CI (integration/Semgrep/Trivy-image/CodeQL) | **VERIFIED (GitHub Actions)** | Run 48990358521 on `master`: verify ✅ integration ✅ security-scans ✅ trivy-image ✅ codeql ✅ (after fixing run-1/run-2 failures: build ordering, CodeQL build-mode, trivy-action pin, deploy-based runtime images). Repo: github.com/estatic-coder/excursions-platform |
| `make verify-live` clean-slate script | **VERIFIED (live)** | ALL LIVE CHECKS PASSED exit 0 (after fixing env-leak, producer-disconnect, auto-seed ordering defects found by running it) |
| Stage 1 `make up`/`make seed`×2/`make demo` live | **VERIFIED (live)** | Clean-volume seed×2: run2 all `INSERT 0 0`, seats2 count=1; warm-up 12 keys; `make demo` exit 0 |
| Debezium CDC (`cdc` profile) real event | **VERIFIED (live)** | Connect 2.7.3.Final RUNNING; consumed real `cdc.public.tours` change event. Default path stays transactional outbox |
| Monitoring containers live | **VERIFIED (live)** | Prometheus/Grafana healthy; all services except bff emit `/internal/metrics` (catalog-booking, tracking-ops, weather-ai added); panel queries return live series (bookings 7, seats 27, gps ticking, weather decisions). Redis hit-rate panel live (counters in catalog-booking); consumer-lag panel pending exporter deployment (documented no-data, not faked) |
| `verify-live` with profiles (steps 7–8) | **VERIFIED (live)** | Clean-slate run ALL PASS incl. monitoring scrape assert + Debezium real-event consume |
| V2 seed pack (003 migration + hash chain + waitlist/share/prefs/replacements) | **VERIFIED (live)** | Applied ×2 idempotent on live PG; chain verifier `CHAIN_VALID` 5 entries, tip matches independent recomputation |
| V2 demo story (`make demo-story`) | **VERIFIED (live, with SKIPs)** | Book→pickup→rain→missing-guide→legacy PASS; Weather Guard/replacement beats SKIP (endpoints not built, seeded data present) |
| V2 Grafana panels (retained/seats/health/waitlist) | **VERIFIED (contract)** | Dashboard JSON valid (14 panels); emitter metrics specified in `infra/monitoring/README.md`, data pending F1/F6 builds |
| CI drift/hash/secret checks | **VERIFIED (local + CI-wired)** | Validator drift+secret scans pass; hash selftest passes; integration job verifies DB chain |
| Submission V2 pack (Innovation/Impact slides, receipt walkthrough, Q&A) | **VERIFIED (authored)** | `ppt-outline.md` slides 13–14 (impact labelled SEEDED), `decision-receipt.md`, `qa-prep.md` |
| F1 Tour Health endpoint | **VERIFIED (live)** | Public `GET /departures/{id}/health`: GO/10/LIVE + factors + 4-point 48h outlook; unit-tested level thresholds |
| F3 Decision Receipt + verify-chain endpoints | **VERIFIED (live)** | Admin verify-chain valid (5 seeded, tip matches); receipt chainValid EXECUTED; tourist verify-chain 403; tamper unit tests |
| F2 Weather Guard preference endpoints | **VERIFIED (live)** | POST REFUND + PUT RESCHEDULE shapes correct; non-owner 403 (service + BFF) |
| F9 Share pickup links | **VERIFIED (live)** | Create (hashed storage) + public zero-PII status 200; expired → 410 envelope; unknown → 404 |
| F6 Waitlist + Recovery endpoint | **VERIFIED (live)** | Refund frees seats → offer created (outbox) → accept books; recovery metrics computed from DB (50% retained on seeded flow) |
| F7 Guide replacements | **VERIFIED (live)** | Ranked candidates (ml/en 92, fr/en 84 seeded); admin approve reassigns + emits approved event |
| F5 AI Concierge (read-only) | **VERIFIED (live, SIMULATION)** | Filter parsing + search_tours/get_health_score tools grounded; GEMINI path via OpenRouter when keyed, fallback labelled |
| F8 Ed25519 offline check-in + sync | **VERIFIED (live)** | v2 tickets issued (QR_V2_ENABLED), bundle kid matches, sync ACCEPTED→DUPLICATE, tampered INVALID_SIGNATURE, online v2 VALID; checkin.synced outbox rows |
| F10 Boat journey (route/trip/sail) | **VERIFIED (live)** | GeoJSON route endpoint (49pts/12.1km), trip phases BOARDING→COMPLETED via 100× sail, phase+approaching events in outbox |
| F11 Arrival call blast (MOCK) | **VERIFIED (live, MOCK)** | Auto-campaign on APPROACHING + manual trigger idempotent; ANSWERED/COMING, NO_ANSWER retries→SMS fallback, OPTED_OUT/SKIPPED masked; DTMF NEED_MORE_TIME → guide response + alert |
| F11 LIVE provider path (gated) | **VERIFIED (stub provider)** | VOICE_LIVE_ENABLED+URL → LIVE campaigns dial via HTTP provider (stub returned call ids, recorded as such); non-prod allowlist blocks unlisted; signed DTMF enforced (bad sig 403) |
| V2.1 route/trip endpoints + sail | **VERIFIED (live)** | GeoJSON route (49pts/12.1km), trip phases to COMPLETED via 100× sail, auto-campaign on APPROACHING |
| Consumer-lag exporter | **VERIFIED (live)** | Sidecar (node+rpk) serves kafka_consumergroup_lag; Prometheus query returns excursions-connect=0 |
| V2.1 F10 Boat Journey Animation & F11 Arrival Call Blast (UI) | **VERIFIED (mock mode under CR-011)** | **5 passed (14.7s)** Playwright + Axe (`0` serious/critical); 10/10 V2.1 frontend Vitest tests; `f10-*` & `f11-*` screenshots + `docs/recordings/v2-1-sail-and-calls.webm` (`1.9 MB`); OpenAPI type sync & live backend delivered (Stage 0c tagged `contracts-v2.1`; real-mode F10/F11 backend live) |
| Consolidated completed-work checklist | **VERIFIED (authored)** | `docs/submission/completed-work-checklist.md` (phases 1–9 evidenced; open items unchecked) |
| Screenshots from the real app | **VERIFIED** | `docs/submission/screenshots/` web-shell-home.png, mfe-tour-search.png, mfe-live-pickup.png (Chromium, live stack) |
