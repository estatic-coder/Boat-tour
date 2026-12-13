# Completed Work Checklist — Kerala Excursions Platform (Project #07)

Scope note: built primarily by the OpenCode platform lane (infra/legacy/docs/CI/contracts),
with frontend/backend lanes landing their slices on the same `master` history.
Every checked item was verified by a real command (live stack, tests, or CI) —
evidence refs in brackets. Unchecked = remaining.

## 1. Stage 0 — Contracts foundation
- [x] Environment + repo audit (Docker denied, disk full, JDK 27 were the blockers) [walkthrough opencode-stage0]
- [x] `packages/contracts` proposal: OpenAPI (32 paths), event schemas, data model, risk/agent schemas, TS types, 32 fixtures [06a3cb3]
- [x] Divergence log CR-001…008 vs running ADR contracts; no silent contract edits [docs/contract-requests.md]
- [x] Reconciliation + canonical `contracts-v1` tag (docs/contracts + shared-types) [4a76bcb]
- [x] Contracts v1.1: +4 event types emitted live, schema JSON-validated (2 pre-existing typos repaired), tagged `contracts-v1.1` [5741347]

## 2. Stage 1 baseline platform
- [x] Docker Compose: core + `cdc` profile (Debezium) + `monitoring` (Prometheus :9090/Grafana :3030), healthchecks, named volumes [c1c3ffa]
- [x] Makefile: up/down/logs/seed/demo/migrate/test/lint/typecheck/clean/reset-demo/profiles-check (+ verify-live, demo-story later)
- [x] Migrations `001` (schema) + `002` (prompt tables); Mongo TTL indexes (30d GPS); Redis seat warm-up script [2456094]
- [x] Idempotent SQL seed pack: 9 users/6 guides, Alleppey/Munnar/Trivandrum, en/ml/hi/fr, required scenarios (borderline, cancellable+alt, missing-guide, 2-seats-left) [2456094]
- [x] GPS simulator tool (`tools/gps-simulator`): interpolation lib, 3 Kerala routes, ~3s cadence, accelerated mode [b894e71]
- [x] Java booking office prompt-layout (`legacy/java-booking-office`): export/import, samples (valid/duplicate/malformed/resent) [7277424]
- [x] legacy-sync hardening: processed/failed moves, errors CSV, checksum dedupe proof [1fed70e]
- [x] Missing-guide job placement decided + documented (tracking-ops, CR-007) [infra/jobs/README.md]
- [x] CI 5 jobs: verify, integration (containers + seed×2), gitleaks/Semgrep/Trivy, Trivy-image, CodeQL [c6820f6]
- [x] Monitoring: Prometheus scrape config + Grafana dashboard (9→14 panels), provisioning [c1c3ffa + later]

## 3. Live verification campaign (Docker unblocked, disk recovered 1.5G→13G)
- [x] Core stores healthy; `wal_level=logical` confirmed [live ps]
- [x] SQL seed ×2 idempotent on clean volumes (run2 all `INSERT 0 0`; seats2 count=1); warm-up 12 keys [live psql/redis]
- [x] `make up` 14/14 containers; BFF aggregate health ok ×5 services [3dcc8e5]
- [x] `make demo` ok (3 tours/5 departures); booking + QR + Idempotency-Key replay identical [live curl]
- [x] Legacy live: valid→processed, malformed→failed+errors.csv+dead-letters, resent skipped [live status API]
- [x] GPS publish→Redpanda→`rpk` consume (offsets 0/1, ~3.006s apart) [live]
- [x] Monitoring live (Prometheus/Grafana healthy); Debezium CDC real `cdc.public.tours` event consumed [live]
- [x] Playwright E2E 2/2 (WF1 book+QR, WF3 rain) after selector alignment; 3 real screenshots [live]
- [x] `make verify-live` clean-slate **ALL 8 STEPS PASS** (found+fixed env-leak, producer hang, seed ordering, migration sequencing, credential order) [exit 0, re-verified after alignment]
- [x] Real-mode UI recording (`docs/submission/demo-real-mode.webm`, 65.7s, LIVE BFF detected; frontend builds bake VITE_API_MODE=real by default)
- [x] Automated demo videos: silent WF1+WF3 WebM (33.5s) + TTS-narrated MP4 (3m16s, ffprobe-checked)

## 4. Security hardening (scans executed locally + in CI)
- [x] Gitleaks clean (18 commits, no leaks)
- [x] Trivy fs 9 HIGH/CRITICAL → **0** via pnpm overrides (multer/body-parser/mongodb) [cae9c7f]
- [x] Semgrep 25 → **0**: CI actions SHA-pinned, pnpm supply-chain policies (+pinned exceptions), `.semgrepignore` documented
- [x] Runtime images via `pnpm deploy --prod` + frozen lockfile (image Trivy clean; frontend react-router no longer leaks into API images) [77cb9f4]
- [x] Java Docker image builds + container smoke (non-root USER) [cae9c7f]

## 5. Metrics (all panels except lag have live data)
- [x] legacy-sync `/internal/metrics` (DB gauges) + Prometheus scrape verified [3eb4714 era]
- [x] catalog-booking: bookings-by-outcome, seats available, cancellations, Redis hit/miss counters [live queries]
- [x] tracking-ops: GPS updates (Mongo count), guide check-ins
- [x] weather-ai: decisions by mode/action
- [x] Grafana 14 panels incl. V2 (retained %, seats refilled, health distribution, waitlist conversion — emitters specified, data as backends land)

## 6. Stage 0b — Contracts V2 (tagged `contracts-v2`, owner-approved)
- [x] OpenAPI F1–F9 paths + schemas (health, weather-guard, receipt/verify-chain, concierge, waitlist/recovery, replacements, offline bundle/public-key/sync, share links) [4dcad63]
- [x] 6 new event schemas (16 total); data-model §5 (hash chain, 6 tables, Ed25519)
- [x] 21 new fixtures incl. computed hash chain (verified+tampered — independently recomputed ✅), expired share (410), mixed sync batch, real Ed25519 **public** key
- [x] ADR-010 (HMAC→Ed25519), task-list V2 P-levels + cut order, architecture §7, CR-009 delivered note
- [x] Validator: 53 fixtures / 50 paths / 16 events + drift & secret scans; strict tsc ✅

## 7. Stage 1 V2 additions (platform lane)
- [x] Seed pack: migration `003`, sold-out departure, waitlist entry/offer, hashed share link, Weather Guard prefs, 2 guide replacements, 5-entry hash chain — live ×2 idempotent, DB verifier `CHAIN_VALID` [53abcd8]
- [x] `make demo-story` scripted story (book→pickup→rain→missing-guide→legacy PASS; WG/replacement SKIP documented)
- [x] CI: contract-drift + fixture-secret checks in validator; hash-chain selftest + DB verification in integration job
- [x] Submission: Innovation + Impact slides (impact labelled SEEDED), Decision Receipt walkthrough, Q&A prep

## 8. V2 features built — real-mode backend + BFF (frontend UI by frontend lane)
- [x] F1 Tour Health endpoint (score/level/factors/48h outlook) [ec5b2c8]
- [x] F3 Decision Receipts + verify-chain (recomputed validity, owner/admin guards) [ec5b2c8]
- [x] F2 Weather Guard POST/PUT (owner-enforced; non-owner 403 live) [eb4b9b2]
- [x] F9 Share links (hashed storage, zero-PII public status, 410 expiry) [eb4b9b2]
- [x] F6 Waitlist + Recovery (join/leave/offers/accept; refund seat-restore; metrics) [2bdcc0e]
- [x] F7 Guide replacements (ranked, admin approve, events) [2bdcc0e]
- [x] F5 Concierge (read-only tools; SIMULATION fallback labelled; GEMINI via OpenRouter when keyed) [2bdcc0e]

## 9. Repo / CI state
- [x] Public repo + pushed: github.com/estatic-coder/excursions-platform
- [x] Tags remote: `contracts-v1`, `contracts-v1.1`, `contracts-v2`
- [x] GitHub CI green ×4 consecutive runs (latest `49074631885`, 5/5 jobs on F6/F7/F5 commit)
- [x] Suites: unit 52/52 (post-merge full run), typecheck clean, validator green
- [x] `codex/backend-ai` merged into master (3 conflicts resolved as unions; split stack coexists pending cutover decision)

## Remaining (unchecked — by design, needs owners/you)
- [x] F8 Ed25519 offline check-in (v2 issuance behind QR_V2_ENABLED, bundle/public-key, batch sync with re-verification; live ACCEPTED/DUPLICATE/TAMPER + online VALID)
- [x] F11 LIVE provider path (gated HTTP dialler + allowlist + HMAC webhooks; stub-provider verified end-to-end, MOCK remains default)
- [ ] Human-narrated 3–4 min demo video (TTS + silent recordings exist)
- [x] Consumer-lag exporter (sidecar node+rpk serving kafka_consumergroup_lag; Prometheus query verified live)
- [x] Credential alignment `@demo.test` + `DEMO_PASSWORD` seed env (all 15 hardcoded sites updated; live-verified new/old/alt-password logins)
- [ ] CR-009 follow-ups beyond v2 tag (feature builds F1–F9 UI completion by frontend lane)
