# AGENTS.md — Project #07 Rules, Map & Conventions

Project: **Local Sightseeing, Boat Tour & Guide Booking Platform** (Kerala Excursions)  
Repo root: `/home/zeraphynx/Projects/excursions-platform`

## Non-Negotiable Rules
1. **Honesty**: Never claim a feature works, test passed, screenshot/recording exists, or agent ran unless verified with real output. Label simulation modes `SIMULATION` visibly in UI and logs. Never call a transactional outbox "Debezium CDC". Never claim Gemini ran when in simulation mode.
2. **No Secrets**: Never commit `.env`, API keys, JWT secrets, or HMAC keys. Configure everything via env vars and maintain `.env.example`. Never log or screenshot secrets.
3. **Architecture Lock**: Never silently alter the agreed architecture (MFE + BFF + NestJS + Postgres/Mongo/Redis/Redpanda + Leaflet). Propose changes with rationale and wait for approval.
4. **No Fake P0s**: A P0 item (Slices 0–3, legacy CSV import, 3-minute demo) may never be replaced by a static mockup.
5. **Graceful Degradation**:
   - Missing `GEMINI_API_KEY` → labelled deterministic scripted agent (`SIMULATION`) using the exact same tool interface.
   - Open-Meteo unreachable → deterministic weather fixtures.
   - Map tiles unavailable → coordinate/route card + status timeline fallback pickup view.
   - No SMS/push credentials → persisted mock notification sink (`notifications_log` + SSE/UI banner).
6. **Git & Docs Discipline**: Small, meaningful commits. Keep `CHANGELOG.md` and `docs/task-list.md` current. Record every completed slice in `docs/walkthroughs/slice-N.md`.
7. **Scope Guard**: Cut only from the bottom (P2 → P1) if time runs short, never by faking P0, and announce any cut.

## Key Commands (Target)
- `make up` — Start Postgres, MongoDB, Redis, Redpanda + apps via Docker Compose
- `make down` — Stop stack
- `make demo` — Reset DB/caches and seed the 3-minute Kerala demo scenario
- `make test` — Run deterministic unit + integration tests (no live weather API calls)
- `make test-e2e` — Run Playwright E2E tests (Workflows 1 & 3)
- `pnpm -r typecheck && pnpm -r lint` — Workspace static checks

## Repository Folder Map (Planned)
```text
excursions-platform/
├── AGENTS.md                  # This file (<1 page operational rules)
├── CHANGELOG.md
├── Makefile
├── docker-compose.yml         # Core stack + optional P2 `cdc` profile
├── .env.example
├── apps/
│   ├── web-shell/             # React+Vite+Tailwind host + Admin Ops + Demo Control Panel
│   ├── mfe-tour-search/       # Vite Module Federation: discovery, filters, detail, booking, QR pass
│   ├── mfe-live-pickup/       # Vite Module Federation: Leaflet map, SSE tracking, tile fallback
│   ├── mfe-guide-checkin/     # Vite Module Federation: guide dashboard, QR scanner/verifier, manifest
│   └── bff/                   # NestJS BFF: JWT/RBAC, rate-limit, CORS, SSE/WS, service proxy
├── services/
│   ├── catalog-booking/       # NestJS: catalog, Redis Lua seats, idempotent pay, HMAC QR, outbox
│   ├── tracking-ops/          # NestJS: GPS simulator/ingest, Mongo GPS logs, alerts, audit log
│   ├── weather-ai/            # NestJS: Open-Meteo/fixtures, deterministic risk, Gemini/sim agent
│   ├── legacy-sync/           # NestJS: CSV poll/checksum/validate/upsert/dead-letter/export
│   └── legacy-java-office/    # Minimal Java on-prem booking office simulator (CSV export/import)
├── packages/
│   ├── shared-types/          # TS contracts matching docs/contracts/*
│   ├── ui-kit/                # Shared Tailwind travel-booking UI components
│   └── observability/         # Logger, Prometheus metrics, correlationId helpers
├── infra/                     # Init SQL, Redpanda topics, optional Debezium connector, Prometheus/Grafana
├── tests/                     # Integration, concurrency, security, Playwright E2E
└── docs/
    ├── architecture.md
    ├── implementation-plan.md
    ├── task-list.md
    ├── technical-decisions.md
    ├── contracts/             # OpenAPI, event schemas, DB ER model (frozen before code)
    └── walkthroughs/          # slice-0.md .. slice-7.md
```

## Coding & Security Conventions
- TypeScript strict mode everywhere (`strict: true`, no `any` in contracts).
- Server-side RBAC (`Tourist`, `Guide`, `Admin`) enforced in BFF & services; frontend state never grants authority.
- QR payload contains ONLY `ticketId`, `departureId`, `exp`, `nonce`, `sig` (HMAC-SHA256) — zero PII or payment data; single-use check-in enforced transactionally.
- Every Redpanda consumer and payment/rebook/cancellation mutation is idempotent via `idempotency_key` / `processed_events`.
- Weather AI never invents measurements, overrides hard thresholds, or auto-moves a customer without explicit choice.
