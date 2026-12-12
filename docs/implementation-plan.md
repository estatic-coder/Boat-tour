# Implementation Plan — Project #07 (Kerala Excursions Platform)

## 1. Environment Assessment (Verified)
- **OS**: Linux (`7.3.6-arch1-2`, `x86_64`)
- **Available runtimes/tools**: Node.js `v26.13.1`, `pnpm 12.25.1`, `npm`, `python3`, `git`, `gh`, `make`, `java`/`javac`, `mongod`/`mongosh`, `ffmpeg`
- **Missing locally**:
  - `docker` / `docker-compose` / `podman` (not installed in current PATH)
  - `psql`, `redis-server`/`redis-cli`, `rpk` (Redpanda), `chromium`/`google-chrome`, `obs`
  - `GEMINI_API_KEY` / `GOOGLE_API_KEY` (not set in shell env)
- **Impact**:
  - `docker-compose.yml` + `Makefile` will be authored for standard Docker Compose, **but Docker must be available/installed on the execution host before Slice 0 can boot and verify**.
  - Without `GEMINI_API_KEY`, the Weather AI agent runs in its labelled `SIMULATION` mode (deterministic scripted agent over the same 5 tools). Providing a valid key in `.env` switches to live Gemini tool-calling without code changes.
  - Playwright E2E (`Slice 6`) requires Playwright Chromium browser binaries installed when Docker/host permits.

## 2. Priority Tiers & Scope Protection
- **P0 (Must Ship — Never Fake)**: Slice 0 (Walking Skeleton + Demo Control Panel), Slice 1 (Booking + Redis Lua + Payment + HMAC QR), Slice 2 (Live Pickup Map + GPS Sim + SSE + Fallback), Slice 3 (Weather AI + One-Tap Swap/Refund), Slice 5 Core (Legacy Java Office + CSV Sync/Import), 3-minute Demo flow (`make demo`).
- **P1 (Ship If Budget Allows)**: Slice 4 (Guide QR Check-In + 30-min Missing-Guide Alert + Admin Audit), Slice 6 (RBAC/Security Hardening, Prometheus/Grafana basics, GitHub Actions CI, Playwright E2E), Slice 7 (Full Submission Pack: README, diagrams, 12-slide PPT outline, 3-4 min voice script, final checklist).
- **P2 (Cut First If Time Runs Short)**: Debezium CDC Compose profile (`--profile cdc`), advanced Grafana dashboards, extended SAST/DAST (CodeQL), real SMS/email providers.

## 3. Time-Budget Analysis (What Fits vs. What Will Not Fit)
Because the time budget (`[FILL IN: hours/days available]`) was left open in the brief, the plan is calibrated across three realistic hackathon horizons:

| Time Budget | Included Scope | Excluded / Cut (What Will Not Fit) |
|---|---|---|
| **24 hours (Tight)** | P0 only: Slices 0, 1, 2, 3 + minimal Slice 5 CSV import + `make demo` + basic README | **Cuts**: All P2s; Slice 4 automated 30-min scheduler (keep manual QR verify if time permits, else cut); Playwright E2E; Grafana; GitHub Actions CI; full PPT/voice polish |
| **48 hours (Target Hackathon)** | **P0 + P1**: Slices 0–6 (except P2s) + full Slice 7 submission pack | **Cuts**: P2s (Debezium CDC Compose profile, advanced Grafana dashboards, CodeQL if repo lacks GHAS, real SMS/email gateways) |
| **72+ hours (Complete)** | **P0 + P1 + P2**: Full slices 0–7 including Debezium CDC profile and Grafana dashboards | Real paid payment gateway & live Twilio/SMTP credentials (always sandboxed/mocked for demo safety) |

## 4. Vertical Slices & Complexity / Priority Estimates

| Slice | Title | Priority | Complexity | Est. Effort | Key Deliverable & Demo Checkpoint |
|---|---|---|---|---|---|
| **0** | Walking Skeleton | P0 | Medium | 4h | `pnpm` monorepo, `docker-compose.yml`, `Makefile` (`up`, `demo`), Postgres/Mongo/Redis/Redpanda init + Kerala seed, BFF + `catalog-booking`, `web-shell` + `mfe-tour-search` rendering live tours from Postgres via Redis cache, Admin Demo Control Panel shell |
| **1** | Book & QR Pass (WF 1) | P0 | High | 5h | Same-day & language filters, atomic Redis Lua seat decrement + compensation, idempotent mock payment, HMAC-SHA256 QR pass, transactional outbox → Redpanda (`seat.booked`, `booking.confirmed`), concurrency test on final seats |
| **2** | Live Pickup Map (WF 2) | P0 | High | 5h | `tracking-ops` GPS simulator (3 s, Alleppey/Munnar/Trivandrum routes), Mongo `gps_logs` + Redis latest cache, BFF SSE stream, `mfe-live-pickup` Leaflet map + tile-error fallback, 3 states (`Not started`/`En route`/`Arrived`), distinct pickup/last-seen/arrived markers |
| **3** | Weather AI & One-Tap Swap (WF 3) | P0 | Very High | 6h | Open-Meteo (+ marine) + deterministic fixtures, deterministic per-tour-type risk engine, 5-tool Gemini agent + labelled `SIMULATION` fallback, full AI decision persistence, notifications, cancellation screen, one-tap alternative matching + reschedule/refund |
| **4** | Guide Check-In & Ops (WF 4) | P1 | Medium | 4h | `mfe-guide-checkin` manifest + QR verifier (valid/used/expired/invalid/wrong-departure), single-use replay protection, 30-min missing-guide alert with accelerated demo clock, Admin alerts & audit log view |
| **5** | Legacy Integration (WF 5) | P0/P1 | Medium | 4h | `legacy-java-office` CSV exporter/importer, `legacy-sync` (poll, SHA-256 dedupe, validate, idempotent `external_ref` upsert, `legacy_dead_letters`, export back to CSV), sample CSVs, Admin Legacy Import view |
| **6** | Hardening, CI & E2E | P1 (P2 CDC) | Medium-High | 5h | RBAC enforcement tests, rate-limiting, Prometheus `/metrics` + basic Grafana, GitHub Actions (lint, typecheck, tests, Semgrep, gitleaks, Trivy), Playwright E2E for WF 1 & WF 3; optional P2 `--profile cdc` Debezium |
| **7** | Submission Pack | P1 | Low-Medium | 3h | Complete `README.md`, 5 architecture/sequence/legacy diagrams, 12-slide PPT outline, 3–4 min synced voice script, verified final checklist, demo walkthroughs |

*(Note: Legacy CSV import is P0 per `PRIORITIES AND CUTS`, so Slice 5 core import sits in P0 while optional bidirectional export polish sits in P1.)*

## 5. Workstream Dependency Matrix
Contracts in `docs/contracts/` **must be frozen before parallel work begins**. One owner per directory prevents merge conflicts.

| Workstream | Owned Directories | Depends On | Unlocks |
|---|---|---|---|
| **WS-A: Infra & Data** | `docker-compose.yml`, `Makefile`, `infra/`, `.env.example`, `packages/shared-types` | Frozen contracts (`data-model.md`, `events.schema.json`) | WS-B, WS-C, WS-D, WS-E |
| **WS-B: Backend Core** | `apps/bff`, `services/catalog-booking`, `services/tracking-ops`, `services/legacy-sync`, `services/legacy-java-office` | WS-A (schemas + running stores), frozen `openapi-bff.yaml` | WS-C, WS-D, WS-E |
| **WS-C: Frontend MFEs** | `apps/web-shell`, `apps/mfe-*`, `packages/ui-kit` | Frozen `openapi-bff.yaml`, `packages/shared-types` | WS-E (Playwright), Demo |
| **WS-D: Weather AI** | `services/weather-ai` | WS-A, `catalog-booking` departure/booking APIs & contracts | WS-C (Ops & Cancel screens), WS-E |
| **WS-E: Security, Tests & CI** | `tests/`, `.github/workflows/`, `packages/observability` | WS-B + WS-C + WS-D slice milestones | Slice sign-offs, Release |
| **WS-F: Docs & Submission** | `docs/`, `README.md`, `CHANGELOG.md` | Verified outputs from WS-A..E | Final Submission Pack |

**Execution mode**: If parallel subagents/worktrees are used after Phase 0 approval, run WS-A first, then fan out WS-B, WS-C, WS-D in parallel against frozen contracts, with WS-E validating each slice. If running sequentially (single worker), execute slice-by-slice in order 0 → 7.

## 6. Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| **Docker missing on current host** | High (observed) | Critical | Provide standard `docker-compose.yml` + flag blocker immediately in Phase 0; ask user to install/enable Docker or confirm target Docker host before Slice 0 execution |
| **Vite Module Federation version/CORS friction** | Medium | High | Lock `@originjs/vite-plugin-federation` config and shared React singletons in Slice 0; serve built preview bundles in Docker so `remoteEntry.js` loads deterministically |
| **No `GEMINI_API_KEY` during live demo** | High (observed) | Medium | Implement deterministic scripted agent using identical 5-tool interface, visibly badged `SIMULATION` in UI/logs; seamlessly upgrades if key is provided |
| **Open-Meteo network failure / rate-limit during demo** | Medium | High | Built-in deterministic Kerala weather fixtures triggered automatically on error/timeout or via Demo Control Panel scenario injection |
| **OpenStreetMap tile blocking / offline venue Wi-Fi** | Medium | High | Leaflet tile `onerror` listener + automatic switch to styled route-progress card showing pickup coordinates, distance/ETA, and status timeline |
| **Overselling final seats under concurrent load** | Low (if Lua) | High | Atomic Redis Lua decrement + compensation + Postgres `CHECK (seats_remaining >= 0)` + dedicated concurrency integration test |
| **Duplicate cancellation or silent AI auto-rebook** | Low | High | Server-side idempotency guard on departure status + hard code rule preventing `rebook_or_refund` without explicit customer action |

## 7. Local Setup (Target Post-Approval)
1. Copy `.env.example` to `.env` and fill local dev secrets (`JWT_SECRET`, `QR_HMAC_SECRET`, optional `GEMINI_API_KEY` + `GEMINI_MODEL`).
2. Run `pnpm install`.
3. Run `make up` (Docker Compose starts Postgres, MongoDB, Redis, Redpanda, BFF, services, Java office, and MFE/shell apps).
4. Run `make demo` to reset and seed the Kerala 3-minute demo scenario.
5. Open `http://localhost:5173` (Shell + MFEs) and `http://localhost:3000/docs` (BFF OpenAPI).

## 8. Test Strategy
All automated tests run against **deterministic fixtures** (no live Open-Meteo or Gemini calls in CI/test runs):
1. **Unit & Domain Logic Tests (Vitest)**:
   - Risk engine thresholds (`boat`, `hike`, `city_walk`)
   - Low-confidence / soft-breach → `recommend-only` behavior
   - Admin override persistence
   - Alternative departure matching (tour similarity, language, time window, seats, proximity)
   - HMAC QR signing, expiry, wrong-departure, tampering rejection
2. **Integration & Concurrency Tests**:
   - Concurrent final-seat booking race (e.g., 10 parallel requests for 2 remaining seats → exactly 2 succeed, 8 get `409`, 0 negative seats)
   - Payment idempotency (`Idempotency-Key` replay returns original booking without double-charge or double-decrement)
   - QR replay protection (first check-in `200`, second check-in `409 ALREADY_USED`)
   - Role authorization (Tourist blocked from Guide/Admin endpoints; Guide blocked from Admin Weather override)
   - Legacy CSV sync idempotency (same file checksum skipped; same `external_ref` upserted once) and invalid rows routed to `legacy_dead_letters`
3. **End-to-End Tests (Playwright)**:
   - **Workflow 1**: Search Alleppey boat tour (same-day, language filter) → book → receive QR ticket
   - **Workflow 3**: Inject severe rain → departure cancelled → tourist sees cancellation alert → one-tap reschedule or refund
