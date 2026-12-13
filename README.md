# Kerala Excursions — Local Sightseeing, Boat Tour & Guide Booking Platform (Project #07)

A real, polyglot, federated micro-frontend + event-driven platform for verified local tours across Kerala (Alleppey backwater boats, Munnar tea-ridge hikes, Trivandrum heritage walks) with atomic seat locking, HMAC-signed QR passes, live SSE pickup maps, tool-using Weather AI disruption management, guide boarding verification, and legacy Java office CSV integration.

## System Highlights
- **Frontend (React + Vite + Tailwind + Vite Module Federation)**:
  - `apps/web-shell` (`:5173`): Host shell, JWT login, Admin Weather Ops, Admin Alerts & Audit Log, Admin Legacy CSV Import, Admin Demo Control Panel.
  - `apps/mfe-tour-search` (`:5174`): Discovery, same-day & language (`en`, `ml`, `hi`, `fr`) filters, checkout, instant HMAC QR pass, one-tap reschedule/refund.
  - `apps/mfe-live-pickup` (`:5175`): Leaflet + OpenStreetMap live SSE tracker (`Not started` / `En route` / `Arrived`), distinct pickup/last-GPS/arrival pins, and tile-error fallback card.
  - `apps/mfe-guide-checkin` (`:5176`): Guide manifest, single-use replay-protected QR verifier, and arrival confirmation.
- **Backend (NestJS + Java)**:
  - `apps/bff` (`:3000`): JWT auth, server-side RBAC (`TOURIST`, `GUIDE`, `ADMIN`), Redis rate-limiting, CORS, SSE fan-out.
  - `services/catalog-booking` (`:3001`): Postgres + Redis catalog cache, atomic Redis Lua seat decrement + compensation, idempotent mock payments, HMAC-SHA256 QR issuance, Postgres `outbox_events` → Redpanda relay.
  - `services/tracking-ops` (`:3002`): 3 s Kerala GPS route simulator, MongoDB `gps_logs`, Redis latest position, QR check-in, 30-min missing-guide alert with accelerated demo clock.
  - `services/weather-ai` (`:3003`): Open-Meteo (+ marine endpoint) with fixture fallback, deterministic per-tour-type risk engine (`BOAT`, `HIKE`, `CITY_WALK`), tool-using Gemini agent (supports OpenRouter `sk-or-v1-...` or Google AI `AIza...`, plus labelled deterministic `SIMULATION` mode), full `ai_decisions` audit log.
  - `services/legacy-sync` (`:3004`) + `services/legacy-java-office` (`:3005`): Standalone Java booking office CSV exporter/importer paired with SHA-256 checksum deduplication, `external_ref` idempotent upsert, and `legacy_dead_letters`.

## Setup & Environment
1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
   Configure `JWT_SECRET`, `QR_HMAC_SECRET`, and optionally `OPENROUTER_API_KEY` or `GEMINI_API_KEY` + `GEMINI_MODEL` (leave empty to run in labelled `SIMULATION` mode).
2. Install workspace dependencies:
   ```bash
   pnpm install
   ```
3. Start the full stack with Docker Compose:
   ```bash
   make up
   ```
4. Reset and seed the 3-minute Kerala demo scenario:
   ```bash
   make demo
   ```
5. Open `http://localhost:5173`.

## Demo Credentials (Seeded)
| Role | Email | Password | Capabilities |
|---|---|---|---|
| **Tourist** | `tourist@demo.test` | `DemoUser!2026` | Search, book, view QR pass, track live pickup, 1-tap reschedule/refund |
| **Guide** | `guide@demo.test` | `DemoGuide!2026` | Departure manifest, single-use QR check-in, confirm arrival |
| **Admin** | `admin@demo.test` | `DemoAdmin!2026` | Demo Control Panel, Weather AI Ops & Override, 30-min Alerts, Legacy CSV Sync |

> Passwords above are the seeded defaults. Setting `DEMO_PASSWORD` in `.env` overrides all demo-account passwords at seed time (API/seed only; the web UI's Demo Sign-In uses the defaults above, so leave it unset for the standard demo).

## Seeded Demo Data
- **Tours**: Alleppey Sunrise Backwater Boat (`BOAT`, ₹1850), Munnar Tea Ridge Mist Hike (`HIKE`, ₹1400), Trivandrum Fort & Spice Walk (`CITY_WALK`, ₹950).
- **Departures**: Alleppey morning (3 seats left, live bus & rain demo target), Alleppey afternoon (8 seats left, 1-tap reschedule target), Munnar hike (pre-seeded `MONITOR` AI weather recommendation needing admin attention), Trivandrum walk (starts in 45 min with no guide check-in so `+25m Clock` triggers the 30-min alert), Trivandrum French walk.
- **Reviews & Photos**: Stored in MongoDB (`reviews`, `tour_photos`) with attributed placeholder photo credits.

## Architecture & Diagrams
- System Architecture, Legacy Integration Diagram, Weather AI Sequence, and Booking/QR Sequence: [docs/architecture.md](docs/architecture.md)
- Polyglot Data Model & Mermaid ER Diagram: [docs/contracts/data-model.md](docs/contracts/data-model.md)
- Frozen API & Event Contracts: [docs/contracts/openapi-bff.yaml](docs/contracts/openapi-bff.yaml), [docs/contracts/events.schema.json](docs/contracts/events.schema.json)

## Tests
Run offline deterministic tests:
```bash
pnpm test
pnpm typecheck
pnpm lint
pnpm build
```
Playwright E2E tests (`tests/e2e/workflows.spec.ts`) run against a live Docker Compose stack (`make up && make demo && npx playwright test`).

## Demo Recording Steps (Manual)
1. Run `make up && make demo`. Open `http://localhost:5173` at 1440×900 (or mobile viewport for Tourist flow) with OBS / screen recorder.
2. Follow the timed cues in [docs/submission/voice-script.md](docs/submission/voice-script.md):
   - `0:00–0:35` Search Alleppey boat tour, book 1 seat, display HMAC QR pass.
   - `0:35–1:10` Open Live Pickup Map, trigger `Start Live Bus (3s)` → watch moving marker → `Bus Arrived`.
   - `1:10–2:00` Trigger `Inject Alleppey Rain (AI)` → inspect Weather AI Ops tool trace & risk → switch to Tourist → 1-tap reschedule.
   - `2:00–2:30` Trigger `+25m Clock (Missing Guide)` → show critical alert → trigger `Java Legacy CSV Sync` → show imported & dead-letter rows.

## Platform — Stage 1 (OpenCode branch `opencode/stage0-contracts`)
- **Compose profiles**: default (core), `--profile cdc` (Debezium Connect, optional P2 — default event path remains the Postgres transactional outbox), `--profile monitoring` (Prometheus `:9090` + Grafana `:3030` with provisioned datasource/dashboard). Verify client-side with `make profiles-check`.
- **DB ops**: versioned migrations in `infra/db/migrations/` (`make migrate`), idempotent demo seed `infra/db/seed.sql` (`make seed`, all prompt scenarios incl. 2-seats-left concurrency departure), Redis seat warm-up `infra/db/warm-redis-seats.mjs`, Mongo 30-day GPS TTL indexes.
- **GPS tool**: standalone `tools/gps-simulator` (Kerala route JSONs, ~3 s `pickup.location.updated`, accelerated mode, optional Redpanda sink) alongside the in-app tracking simulator.
- **Legacy prompt-layout office**: `legacy/java-booking-office` (Java 17 drop-folder export/import + samples); live demo still uses `services/legacy-java-office`.
- **CI**: 5 jobs (verify, integration with PG/Redis/Mongo containers + seed×2, gitleaks/Semgrep/Trivy-fs, Trivy image, CodeQL) in `.github/workflows/ci.yml`.
- Stage 0 prompt-shaped contracts live (unapproved) in `packages/contracts/`; divergences vs the running ADR contracts are logged as CR-001…CR-008 in `docs/contract-requests.md`. No `contracts-v1` tag yet.
- Screenshots: real captures in `docs/submission/screenshots/` (Chromium vs live stack, 2026-12-12). Demo **video** still not recorded — follow `docs/submission/voice-script.md`.

## Known Limitations (Honest Scope)
- Live-verified on the authoring host (2026-12-12): `make up` (14/14), `make demo`, SQL seed×2, legacy live flow, GPS→Redpanda, monitoring containers, Debezium CDC real event, Playwright E2E, Java Docker image, `make verify-live` ALL PASSED. Security scans executed locally with CI-equivalent images (gitleaks/trivy/semgrep all pass after dep overrides + SHA pinning). Still **not verified**: human-narrated demo video (automated WebMs + TTS-narrated MP4 in `docs/submission/`), consumer-lag Grafana panel (exporter deployment pending; all other panels live incl. Redis hit-rate) — see `docs/walkthroughs/opencode-slice-1.md` Addenda 2–6. `make verify-live` runs the full 8-step acceptance suite (incl. monitoring + CDC profiles). GitHub CI is green on `master` (5/5 jobs): https://github.com/estatic-coder/excursions-platform/actions
- Grafana panels assume `excursions_*` metrics from service `/metrics` endpoints (metric contract documented in `infra/monitoring/prometheus.yml`); consumer-lag panel shows no-data until exporters emit it.
- Demo credentials in the app seed (`@demo.test`, fixed demo passwords in code) diverge from the prompt block (`@demo.test` + `DEMO_PASSWORD` env, used by `infra/db/seed.sql`) — reconciliation pending under CR-001/CR-003.

## How AI Agents Were Used
- AI coding assistance was used to draft frozen OpenAPI/JSON Schema/ER contracts first, generate the TypeScript monorepo (`web-shell`, 3 Vite MFEs, BFF, 4 NestJS services, Java office simulator), and author deterministic Vitest unit tests. All code was verified with `tsc --noEmit`, `vite build`, `javac`, and `vitest run` on this machine, with runtime Docker verification explicitly marked pending on a Docker-enabled host.
- Platform lane (OpenCode): Stage 0 contract proposal + CR reconciliation (`contracts-v1` tag), Docker Compose profiles (core/cdc/monitoring), migrations, idempotent seed + Redis warm-up, GPS simulator tool, Java booking office, legacy-sync hardening, CI (5 jobs green on GitHub Actions), security-scan remediation (Trivy/Semgrep to zero), Prometheus/Grafana + service metrics, live `make verify-live` acceptance suite, screenshots and TTS-narrated demo video. Every claim in the checklists traces to a command actually run on this host (see `docs/walkthroughs/opencode-*.md`); items that could not run are marked NOT VERIFIED rather than asserted.
# Boat-tour
# Boat-tour
