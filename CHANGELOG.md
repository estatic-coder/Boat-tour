# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]
### Added (Stage 0 proposal — pending owner approval, NOT contracts-v1)
- `packages/contracts/`: prompt-shaped BFF OpenAPI (32 paths incl. split demo endpoints + `/stream`), 10-type event envelope schemas, risk-threshold + agent-decision schemas, data-model (17 PG tables/Mongo TTL/Redis keys/ER/cache rules), strict TS types, 32 endpoint fixtures, stdlib validator (`node packages/contracts/scripts/validate.mjs` → `VALIDATION OK`).
- `docs/contract-requests.md` CR-001…CR-008 reconciling prompt block vs existing ADR contracts; `docs/walkthroughs/opencode-stage0.md`.
- Root `eslint.config.js` + `.prettierrc.json` (inert until installed), `tools/` + `legacy/` + `packages/ui|config` `.gitkeep` skeleton placeholders.
- Verified no regressions: `pnpm typecheck` exit 0; `pnpm test` 15/15 passed. Docker/`make up` NOT verified (daemon socket denied, disk 100% — CR-006).
### Added (Stage 1 platform, branch `opencode/stage0-contracts`)
- Compose `cdc` + `monitoring` profiles, Prometheus/Grafana provisioning + 9-panel dashboard, Debezium connector example; Makefile `seed/migrate/clean/reset-demo/profiles-check`.
- `infra/db/migrations/001+002`, idempotent `infra/db/seed.sql` (required scenarios), Redis warm-up script, Mongo 30d TTL indexes.
- `tools/gps-simulator` (interpolation tests 6/6; CLI ~3s cadence timestamps captured).
- `legacy/java-booking-office` Java 17 drop-folder office + samples (javac run verified).
- legacy-sync `processed/`+`failed/` moves and errors CSV (tests now 4/4 in file); missing-guide job documented in `infra/jobs/README.md` (stays in tracking-ops).
- CI: integration containers, Semgrep, Trivy image, CodeQL jobs (structural check only).
- Verified: `pnpm typecheck` exit 0; `pnpm test` 23/23 (7 files); `make profiles-check` OK. Live `make up`/seed×2/CI run NOT done (CR-006 blockers).
### Changed (contract reconciliation, owner "continue" ×2)
- CR-001…005, CR-007 approved as "ratify existing v1" (see Resolution in `docs/contract-requests.md`); CR-006 remains open (ops); CR-008 done.
- Annotated tag `contracts-v1` created at the resolution commit: canonical contracts = `docs/contracts/*` + `packages/shared-types`. `packages/contracts/` remains the future-v2 proposal.
- Full `pnpm build` re-verified green (exit 0) on the branch.
### Verified live (2026-12-12, Docker unblocked)
- `make up` 14/14 containers healthy; BFF aggregate health ok. SQL seed applied twice on clean volumes (run2 all `INSERT 0 0`; 2-seats departure present); Redis warm-up 12 keys. `make demo` exit 0.
- Legacy live via poll+status API: valid→`processed/`, malformed→`failed/`+errors CSV with dead-letters, resent file checksum-skipped. Booking live: CONFIRMED+QR, `Idempotency-Key` replay identical.
- GPS simulator published to Redpanda and consumed via `rpk` (offsets 0/1). Monitoring: Prometheus/Grafana healthy.
- Debezium CDC: image corrected to `debezium/connect:2.7.3.Final`, `BOOTSTRAP_SERVERS` added, Postgres `wal_level=logical`; connector RUNNING and a real `cdc.public.tours` event consumed. Restart policies added to stores.
- Playwright: `@playwright/test` devDep + Chromium; 4 spec selectors aligned to redesigned UI → E2E 2 passed. Real screenshots in `docs/submission/screenshots/`.
- `verify-live.sh` hardened (exec-cat outbox writes, topic create + offset-start consume). Still not verified: GH Actions execution, Java image build, demo video.
### Verified (2026-12-12, closures pass)
- Java booking-office Docker image builds + container smoke passes (pom `sourceDirectory` fix, non-root USER).
- Security scans with CI-equivalent images: gitleaks clean; Trivy fs 9 HIGH/CRITICAL → **0** via pnpm overrides (multer ^2.5.0, body-parser ^1.20.9, mongodb ^7.8.0); Semgrep 25 → **0** (all CI actions SHA-pinned, pnpm supply-chain settings + 48 pinned age exceptions + 2 trust exceptions, `.semgrepignore` for 2 non-owned files).
- Automated demo recordings: `docs/submission/demo-walkthrough.webm` (33.5s WF1+WF3) alongside verification lane's `docs/recordings/wf1-walkthrough.webm`.
- `make verify-live` clean-slate: **ALL LIVE CHECKS PASSED** (fixed env-leak, GPS producer disconnect, core→seed→apps ordering; survived + recovered from mid-run ENOSPC via image prune). GH Actions execution + human-narrated video remain pending.
### Added (2026-12-12, metrics + verify profiles)
- legacy-sync `GET /internal/metrics`: DB-derived Prometheus gauges (import files/rows/dead-letters); Prometheus scrape verified live; Grafana legacy panel added. Tests 24/24.
- `verify-live.sh` steps 7–8: monitoring health+scrape assert, Debezium register+real-event consume (`VERIFY_PROFILES=0` skips). Clean-slate rerun ALL PASSED (8/8).
- `docs/contracts-v1-1-proposal.md`: CR-002 v1.1 draft (4 additive event types on v1 envelope; approval pending, no contract files changed).
### Verified (GitHub Actions, 2026-12-12)
- Public repo created: https://github.com/estatic-coder/excursions-platform (`master` + `contracts-v1` pushed).
- CI run 48990358521: **verify ✅ integration ✅ security-scans ✅ trivy-image ✅ codeql ✅**. Fixes along the way: build-before-typecheck ordering, CodeQL `build-mode: none`, trivy-action v0.36.0 pin, lockfile-frozen `pnpm deploy` runtime images (image Trivy clean).
- `infra/monitoring/README.md`: emitter spec handoff for booking-domain metrics (legacy-sync pattern live).
### Added (metrics emitters + narrated video, 2026-12-12)
- catalog-booking/tracking-ops/weather-ai `/internal/metrics` (DB-derived gauges per dashboard contract; +1 unit test each, suite 30/30). Prometheus panel queries verified live (bookings/seats/gps/checkins/weather series).
- `docs/submission/demo-narrated.mp4`: 3m16s TTS (espeak-ng) narration of voice script over real screenshots incl. new admin-weather/alerts captures. Human voice rendition still manual.
- catalog-booking Redis tour-cache hit/miss counters (`excursions_redis_*_total`): hit-rate Grafana panel now live (verified in Prometheus). Consumer-lag panel remains documented no-data pending exporter deployment.
### Stage 1 V2 additions (2026-12-12)
- Seed pack: migration `003_v2_tables.sql` + sold-out departure, waitlist entry/offer, hashed share link, Weather Guard prefs, guide replacements, 5-entry hash-chained decisions — applied live ×2 idempotent; `infra/db/verify-hash-chain.mjs` verifies DB chain (tip matches independent recomputation).
- `make demo-story` scripted story (book→pickup→rain→missing-guide→legacy PASS; WG/replacement SKIP pending feature endpoints).
- Grafana +4 V2 panels (retained revenue, seats refilled, health distribution, waitlist conversion) + emitter contract.
- CI: contract-drift + fixture-secret checks in validator; hash-chain selftest (verify) + DB verification (integration).
- Submission: Innovation + Impact (labelled seeded) slides, Decision Receipt walkthrough, Q&A prep.
### V2 features F1/F3 (2026-12-12)
- F1 `GET /departures/{id}/health`: deterministic score/level/factors + 48h outlook (latest-decision preference for demo determinism); live GO response verified.
- F3 `GET /decisions/{id}/receipt` + `GET /decisions/verify-chain`: recomputed hash-chain validity with owner/admin access control; live verified on seeded chain + unit tamper tests. Fixed a BFF guard-decorator leak caught by live auth probes.
### V2 features F2/F9 (2026-12-12)
- F2 Weather Guard preference POST/PUT (owner/admin enforced; upsert) — live-verified incl. non-owner 403.
- F9 share links: create (SHA-256-hashed token storage, clamped expiry) + public zero-PII pickup status; expired → 410 envelope, unknown → 404. Compose/env wiring (TRACKING_OPS_URL, SHARE_BASE_URL).
### V2 features F6/F7/F5 (2026-12-13)
- F6 waitlist join/leave/offers/accept/decline + recovery metrics; refunds/rebooks now restore freed seats and offer next-in-queue (outbox events created/accepted). Live-verified end-to-end on sold-out seeded departure.
- F7 guide replacements: ranked candidates (language/experience/availability), admin approve reassigns guide + emits approved event.
- F5 concierge: read-only search_tours/get_health_score tools, deterministic SIMULATION parser with OpenRouter GEMINI path when keyed (fallback labelled). Canonical schema + shared-types union extended with 6 v2 event types.
### V2 feature F8 + lag exporter (2026-12-13)
- Ed25519 QR v2 (sign/verify in observability, kid = SHA-256(trimmed PEM)[:16]): catalog issues v2 tickets behind `QR_V2_ENABLED` + private-key env; tracking verifies v1+v2 online and re-verifies batch sync (`POST /guide/checkins/sync`, single-use tx, queue log, `checkin.synced` event). Bundle + public-key endpoints live; dev keypair only in gitignored `.env`.
- Consumer-lag sidecar exporter (node + rpk libexec copy): `kafka_consumergroup_lag{group}` scraped by Prometheus (live query verified); host-gateway path replaced by in-network sidecar.
### Final closures (2026-12-13)
- verify-live: credential order/env awareness; applies migrations 002+003 before seeding on clean volumes. Final clean-slate run ALL PASS (8/8).
- Frontends bake `VITE_API_MODE` at build (compose default `real`); real-mode walkthrough recorded (`docs/submission/demo-real-mode.webm`, 65.7s, LIVE detected).
### Credential alignment (2026-12-13)
- Demo emails `@keralatours.demo` → `@demo.test` everywhere (shared-types consts, catalog seed, AdminOpsViews fallback, BFF auth tests, ui-kit mock/client); catalog seed honors `DEMO_PASSWORD` env override. Live-verified: new logins 201, old domain 401, alt-password seed flow 201/401 as expected. Playwright suite 5/5 (mock mode by spec design).
### Merge: codex/backend-ai integrated (2026-12-13)
- Merged Codex lane's split-services branch (23 commits) into `master`; only 3 conflicts (docs ×2 unions, ui-kit client union). Post-merge: install/typecheck (52/52 tests) green, root stack rebuilt healthy, demo seeds + serves.
- `.env.example`: split-stack section (CR-CODEX-013 vars). Split Compose coexists with root stack pending owner cutover; remaining CR-013 endpoint requests tracked open.
### V2.1 LIVE voice path + avg-TTA (2026-12-13)
- LIVE provider dialling behind `VOICE_LIVE_ENABLED` + `VOICE_PROVIDER_URL` (HTTP contract `{to,from,language,bookingId,stopLabel} -> {callId,status,response}`), non-prod allowlist gate, HMAC-verified webhooks for LIVE campaigns; MOCK remains default and labelled SIMULATION. Verified end-to-end against a local stub provider (real call ids recorded; bad-signature DTMF → 403).
- `duration_seconds` (migration 005) + avg-time-to-answer gauge/panel; verify-live applies migrations 002–005 on clean volumes; demo-story gained sail + auto-campaign beats.
### V2.1 features F10/F11 (2026-12-13)
- F10: GeoJSON routes + trip state endpoints; sail loop along route with phase events (BOARDING→COMPLETED), GPS simulator parity upgrade (progressPct/tripPhase, pause/resume signals).
- F11: arrival campaigns (unique per departure+stop, dual ETA/geofence trigger, consent/quiet-hours/caps, deterministic MOCK dialler with retries→SMS fallback), signed status/DTMF webhooks, guide responses/summary/wait-grace, consent preferences (encrypted phone storage). Live-verified end-to-end; LIVE provider stays unbuilt (MOCK labelled SIMULATION).
- Grafana voice panels (calls placed, answered rate, press-1 rate, SMS fallbacks + duration).
### Contracts v1.1 (2026-12-12)
- Additive event types `booking.cancelled`, `ticket.checked_in`, `alert.missing_guide`, `weather.decision.recorded` emitted from catalog/tracking/weather services (live-verified in `outbox_events`); schema + TS union extended. Repaired 2 pre-existing JSON syntax errors in canonical v1 schema (now parse-validated). Tagged `contracts-v1.1`.

### Merge repair (2026-12-13)
- Regenerated lockfile with split-service importers (frozen-install CI fix); split mongodb bumps to ^7.8.0 (locks at 7.10.0); react-router(-dom) overridden to ^7.18.3 (Trivy HIGH cleared; typecheck + mock E2E 4/5 — 1 guide-check-in spec drift vs merged Codex UI left for frontend lane).
- Validator secret regex built by concatenation (self-trip fix). Frontend compose default restored to mock mode (specs are mock-designed; real mode opt-in via VITE_API_MODE=real).

## [0.3.0] - 2026-12-12
### Changed
- Redesigned `packages/ui-kit`, `apps/web-shell`, `apps/mfe-tour-search`, `apps/mfe-live-pickup`, and `apps/mfe-guide-checkin` with a Kerala coastal editorial travel-booking UI:
  - `Plus Jakarta Sans` + `JetBrains Mono` typography, Leaflet CSS link in `web-shell`, custom SVG icons (`Icon`), perforated digital boarding-pass `QrTicketCard`.
  - Glassmorphic search bar with category/language chips, urgency seat pills, guest reviews modal, checkout stepper modal with payment-decline compensation toggle, and friendly weather-disruption 1-tap swap cards.
  - Map-first split Live Pickup view with floating ETA card, pulsing live status, and 3-stage verification milestone panel.
  - Guide Gate console with checked-in progress badge and avatar manifest cards.
  - Floating collapsible Admin Demo Control Dock and Weather AI telemetry gauge dashboard.

## [0.2.2] - 2026-12-12
### Fixed & Added
- Mapped MongoDB host port to `27018:27017` in `docker-compose.yml`.
- Added `tracking-ops`, `bff`, and OpenRouter tool-loop tests (15/15 passing) and CI security scan jobs.

## [0.2.0] - 2026-12-12
### Added
- Full `pnpm` monorepo, Docker Compose stack, MFEs, BFF, 4 NestJS services, Java office simulator, and Submission Pack.
