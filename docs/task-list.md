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

## Stage 0 Re-issue Audit (OpenCode, 2026-12-12) — pending approval
- [x] Environment inspected (Arch Linux, Node v26.13.1, pnpm 12.25.1, Docker CLI present but daemon socket denied, disk 100% full, JDK 27 / no Maven)
- [x] Prompt-shaped proposal created in `packages/contracts/` (OpenAPI 32 paths, 10-event envelope, data-model, risk/agent schemas, 32 fixtures, strict TS types) — validated: `VALIDATION OK`, `tsc --strict` OK, workspace typecheck + 15/15 tests still green
- [x] Divergences vs existing ADR contracts logged as CR-001…CR-008 in `docs/contract-requests.md`; walkthrough `docs/walkthroughs/opencode-stage0.md`
- [!] Owner approval + reconciliation + `contracts-v1` tag (Stage 1 blocked until CR-006 host blockers cleared)

## Stage 1: Platform (OpenCode, 2026-12-12) — branch `opencode/stage0-contracts`
- [x] Compose `cdc` (Debezium, optional P2) + `monitoring` (Prometheus/Grafana 9090/3030) profiles; `make profiles-check` OK both
- [x] Makefile `seed`/`migrate`/`clean`/`reset-demo`; `.env.example` completed (DEMO_PASSWORD, monitoring/cdc vars)
- [x] Versioned migrations `infra/db/migrations/001+002`, Mongo 30d TTL indexes, Redis warm-up script (pure-fn verified)
- [x] Idempotent SQL seed `infra/db/seed.sql` (all required scenarios; execution NOT VERIFIED — no Postgres)
- [x] GPS simulator `tools/gps-simulator` (interpolation tests 6/6; ~3s cadence timestamps captured; Redpanda publish NOT VERIFIED)
- [x] Java office `legacy/java-booking-office` (javac 17 run verified; Docker image NOT built)
- [x] legacy-sync processed/failed moves + errors CSV (tests 4/4); missing-guide job stays in tracking-ops (`infra/jobs/README.md`, CR-007)
- [x] CI 5 jobs (verify/integration/Semgrep+Trivy/CodeQL) — structural check only, execution NOT VERIFIED
- [x] Monitoring dashboard JSON (9 panels) + Prometheus scrape config — JSON parse verified
- [!] Live acceptance (`make up` healthy, seed/demo ×2, CI run, screenshots) — blocked by CR-006 (Docker denied, disk full)
- [x] Contract reconciliation recorded (`docs/contract-requests.md` Resolution): CR-001…005/007 approved (ratify existing v1), CR-008 done — annotated tag `contracts-v1` (canonical = `docs/contracts/*` + `packages/shared-types`)
- [x] Full `pnpm build` green on branch (12 packages + MFEs); battery re-verified (typecheck 0, tests 23/23)
- [x] **Live verification (2026-12-12)**: `make up` 14/14 + BFF health ok; SQL seed×2 idempotent (2-seats scenario present); `make demo` ok; legacy valid/malformed/resent live; booking+QR+idempotent replay live; GPS→Redpanda consumed via rpk; Prometheus/Grafana healthy; Debezium CDC real event consumed (`cdc.public.tours`); Playwright E2E 2/2; 3 real screenshots in `docs/submission/screenshots/`
- [x] Java Docker image built + container smoke (non-root USER); security scans executed locally (gitleaks pass, Trivy 9→0 via overrides, Semgrep 25→0 via SHA pins/pnpm policies); automated demo WebMs recorded (`docs/recordings/` + `docs/submission/demo-walkthrough.webm`)
- [x] `make verify-live` clean-slate: **ALL LIVE CHECKS PASSED** (after fixing env-leak / producer-disconnect / auto-seed ordering defects found by running it)
- [x] legacy-sync `/internal/metrics` (DB gauges) + Prometheus scrape verified live + Grafana legacy panel; `verify-live` steps 7–8 (monitoring + CDC) — clean-slate **ALL PASSED**
- [x] CR-002 v1.1 **implemented** (additive 4 event types + emissions, live-verified in outbox; schema typo repairs; tag `contracts-v1.1`)
- [x] **GitHub Actions green**: repo created/pushed (master + `contracts-v1`); run 48990358521 5/5 jobs success after fixing build-ordering, CodeQL mode, trivy pin, deploy-based images
- [x] Monitoring emitter spec for service owners (`infra/monitoring/README.md`)
- [x] Booking-domain metrics emitters live (catalog-booking/tracking-ops/weather-ai `/internal/metrics`, DB-derived; panel queries verified in Prometheus)
- [x] TTS-narrated demo video (`docs/submission/demo-narrated.mp4`, 3m16s espeak-ng over real screenshots)
- [x] Redis hit/miss counters (catalog-booking cache) — hit-rate panel live
- [x] Stage 1 V2 additions: seed pack (003 + chain/waitlist/share/prefs/replacements, live-verified), `make demo-story` (PASS with documented SKIPs), Grafana V2 panels (contract), CI drift/hash/secret checks, submission Innovation/Impact slides + receipt walkthrough + Q&A prep
- [x] Consumer-lag exporter sidecar live (Prometheus query verified)
- [!] Human-narrated demo video (manual; TTS version shipped) + F1–F9 feature builds (backend/frontend lanes)

## Slice 6–7: Verification & Submission Pack
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm build` (12/12 packages), `javac` compilation
- [x] Deterministic Vitest unit/domain suite (`pnpm test`: 4 files, 8 tests passed)
- [x] `.github/workflows/ci.yml` + `tests/e2e/workflows.spec.ts` (Playwright authored)
- [x] `README.md`, 5 Mermaid diagrams, 12-slide PPT outline, 3–4 min synced voice script, `docs/submission/final-checklist.md`, `docs/walkthroughs/slices-0-to-7.md`
- [!] Run Playwright E2E + record 3-minute demo video on Docker-enabled host

## Antigravity (Frontend + Verification — `VITE_API_MODE=mock`)
- [x] Generate API types via `openapi-typescript` & sync `/packages/contracts/fixtures/*.json` into `packages/ui-kit`
- [x] Build `@excursions/ui-kit` coastal Kerala design system + typed event bus + `mock|real` client
- [x] Build `apps/web-shell` + `apps/mfe-tour-search` + `apps/mfe-live-pickup` + `apps/mfe-guide-checkin` with Module Federation singletons (`react`, `react-dom`, `react-router-dom`, `@excursions/ui-kit`)
- [x] Add Admin console (Weather Ops, Alerts/Audit/Bookings/Mock Sink, Legacy CSV, Demo Control Panel) & PWA (`manifest.webmanifest`, `sw.js`, offline QR cache)
- [x] Verify Playwright E2E (Workflows 1–3, `MapFallback`, RBAC guard, `390px` mobile & `1280px` desktop) + `@axe-core/playwright` (`0` serious/critical violations on 5 key screens) in `VITE_API_MODE=mock`
- [x] Capture 9 screenshots in `docs/screenshots/`, `docs/recordings/wf1-walkthrough.webm`, manual recording steps in `docs/recordings/README.md`, and `docs/walkthroughs/antigravity-slice-1..7.md`
- [x] V2 Track A (`Monsoon & Backwater` WCAG AA light/dark tokens, `Fraunces`/`Manrope`/`Noto Sans Malayalam & Devanagari`, `BottomSheet`, `BoardingPassTicket` boost, `F4` on-device pickup assistant, PWA install, Story Stepper, Playwright + Axe `4 passed`) — [antigravity-v2-track-a.md](docs/walkthroughs/antigravity-v2-track-a.md)
- [x] V2 Stage 0b contracts approved & tagged (`contracts-v2` at `4dcad63`)
- [x] V2 Track B (`VITE_API_MODE=mock` complete — `F1`, `F2`, `F3`, `F5`, `F6`, `F7`, `F8`, `F9` + 4/4 Playwright + Axe `0` serious/critical violations + 33/33 Vitest) — [antigravity-v2-track-b.md](docs/walkthroughs/antigravity-v2-track-b.md):
  - [x] **P0** F1 Tour Health Score + 48h outlook (backend endpoint live; frontend `HealthChip` + `WeatherSkyCard` 48h strip verified)
  - [x] **P0** F3 Decision Receipt + hash-chain verification (backend endpoints live; frontend `DecisionReceipt` + tamper alert verified)
  - [x] **P1** F2 Weather Guard pre-chosen fallback (checkout selector + cancellation pre-fill verified in mock mode; real-mode backend live — POST/PUT endpoints, non-owner 403)
  - [x] **P1** F4 “Can I make it?” on-device assistant (Track A shipped UI + 3 unit tests)
  - [x] **P2** F6 Smart Waitlist + Recovery Dashboard (`Join Waitlist`, offers accept/decline, `RecoveryStat` `SEEDED DEMO METRICS`; real-mode backend live — refund frees seats → offer → accept flow verified)
  - [x] **P2** F7 Guide no-show replacement (admin approves + guide roster notice; real-mode backend live — ranked candidates + approve verified)
  - [x] **P2** F8 Offline check-in (Ed25519 key indicator, queued local scans, `/checkins/sync` batch flush; real-mode backend live — v2 issuance behind QR_V2_ENABLED, sync re-verification verified)
  - [x] **P2** F5 AI Concierge (read-only `search_tours` + `get_health_score`, `SIMULATION` badge; real-mode backend live with OpenRouter GEMINI path when keyed)
  - [x] **P2** F9 Share live pickup link (`Share` modal + chromeless `/share/:token` valid & expired 410 views; real-mode backend live — hashed tokens, zero-PII status)
- [x] V2.1 Track A (`F10` GeoJSON curved waterway animation, `VoyageProgressLine`, 5-step `TripPhase` stepper, SVG `MapFallback`, `prefers-reduced-motion`, `TripCompleteScreen`, `PhoneConsentField`, `IncomingCallModal`, `maskPhoneNumber`, **CR-011** Stage 0c request) — [antigravity-v2-1-track-a.md](docs/walkthroughs/antigravity-v2-1-track-a.md)
- [x] V2.1 Track B (`VITE_API_MODE=mock` & official `contracts-v2.1` sync: `56c5bbf` OpenAPI types + 17 V2.1 fixtures synced, 10x `/demo/sail`, `/demo/trigger-arrival-calls`, E.164 checkout & `/account` consent, Tourist `IncomingCallModal`, Guide `"Guests Alerted"` + `Wait 3 more minutes`, Admin `/admin/calls`, **5 passed** Playwright + **0** serious/critical Axe, `10/10` Vitest, `v2-1-sail-and-calls.webm`) — [antigravity-v2-1.md](docs/walkthroughs/antigravity-v2-1.md)
- [x] V2.1 Stage 0c contracts delivered & tagged (`contracts-v2.1` at `56c5bbf`)
- [x] V2.1 Track B real-mode backend (F10 route/trip + sail loop with phases; F11 campaigns/MOCK dialler/signed webhooks/consent — live-verified)
- [x] V2.1 cut order respected (nothing cut: LIVE provider path built gated+allowlisted — stub-verified; retries/DTMF/wake all shipped)
- [x] Switch `VITE_API_MODE=real` in Docker (`web-shell`, `mfe-tour-search`, `mfe-live-pickup`, `mfe-guide-checkin`) and verify live end-to-end flows against BFF `:3000/api/v1` (**11/11** live Playwright checks passed, 7 `real-live-*.png` screenshots verified; noted backend `reset-cli` clearing `departure_routes` in live DB) — [antigravity-v2-1-real-mode.md](docs/walkthroughs/antigravity-v2-1-real-mode.md)
- [x] V3 "Copper Horizon" Theme Override across `ui-kit`, `web-shell`, and all 3 MFEs (`LandingPage`, `<4 KB` `ShipSvg` + `WaterLayer` + `SiteLoader`, `/dev/loader`, `.ch-dark-map` OSM filter, dark `BoardingPassTicket`, `docs/design-tokens.md`, zero V2 tokens remaining, **52/52** Vitest, **6/6** Playwright + Axe `0` serious/critical, `v3-loader-reveal.webm`) — [antigravity-v3-theme.md](docs/walkthroughs/antigravity-v3-theme.md)
- [ ] Manual human-voiced 3-minute screen recording (mock silent WebM + TTS MP4 exist; live mic narration optional/manual)

## Codex — Backend and AI

- [x] Compare the tagged v1 resolution, split-service proposal and booking migrations. Proposal structural validation passed.
- [x] Verify booking mutations, concurrent reservations, check-in and HTTP replay using isolated Compose with OpenCode SQL fixtures.
- [x] Booking reads and payout recording verified against isolated SQL fixtures. Production migration verification pending.
- [x] Stage 0b tag contracts-v2 verified at 4dcad63 with owner approval annotation.
- [x] Exercise the five split services with a real Redpanda broker, Redis, Postgres, Mongo and OpenCode CSV importer on the Codex branch.
- [ ] Root Compose cutover, missing admin write contracts and full release checks remain with the platform team.
- [x] Codex booking image and isolated Postgres/Redis suite on OpenCode migrations 001–003. The default booking layout now matches those migrations.
- [x] F1 fallback, TTL, level transitions and warm BFF p95 under 150 ms on seeded data.
- [x] F2 preview, missing confirmation rejection and explicitly confirmed refund tested. Formal schema update remains in CR-CODEX-012.
- [x] F3 tagged seven-field hash chain, admin review and owner receipt tested. Wider hash coverage pending CR-CODEX-011.
- [x] F5 read-only tool allowlist, returned ID checks and three language fixtures in SIMULATION.
- [x] F6 FIFO holds, expiry, acceptance replay and SQL recovery metrics tested.
- [x] F7 language filtering and approval replay tested. Distance uses scheduled pickups.
- [x] F8 Chromium at 390px verified tampering, replay and queued sync against the real API.
- [x] F9 expiry, rotation and privacy tested. Dedicated revoke operation pending CR-CODEX-013.
- [x] CSV import with two accepted rows, one rejection, checksum replay and cache invalidation.
- [ ] Confirm the remaining contract requests, live providers and full three-minute rehearsal. See docs/walkthroughs/codex-integration.md.
