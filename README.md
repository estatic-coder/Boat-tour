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
| **Tourist** | `tourist@keralatours.demo` | `DemoUser!2026` | Search, book, view QR pass, track live pickup, 1-tap reschedule/refund |
| **Guide** | `guide@keralatours.demo` | `DemoGuide!2026` | Departure manifest, single-use QR check-in, confirm arrival |
| **Admin** | `admin@keralatours.demo` | `DemoAdmin!2026` | Demo Control Panel, Weather AI Ops & Override, 30-min Alerts, Legacy CSV Sync |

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

## Known Limitations (Honest Scope)
- Docker Compose (`make up`), live DB/Redpanda integration, and Playwright browser execution were **not executed** in the authoring sandbox because Docker, Postgres, Redis, Redpanda, and Chromium are not installed in that sandbox.
- Per approved 12-hour scope cuts: Debezium CDC profile, Prometheus/Grafana containers, and Semgrep/Trivy CI containers were omitted.

## How AI Agents Were Used
- AI coding assistance was used to draft frozen OpenAPI/JSON Schema/ER contracts first, generate the TypeScript monorepo (`web-shell`, 3 Vite MFEs, BFF, 4 NestJS services, Java office simulator), and author deterministic Vitest unit tests. All code was verified with `tsc --noEmit`, `vite build`, `javac`, and `vitest run` on this machine, with runtime Docker verification explicitly marked pending on a Docker-enabled host.
