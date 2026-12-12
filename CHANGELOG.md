# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]
### Added (Stage 0 proposal — pending owner approval, NOT contracts-v1)
- `packages/contracts/`: prompt-shaped BFF OpenAPI (32 paths incl. split demo endpoints + `/stream`), 10-type event envelope schemas, risk-threshold + agent-decision schemas, data-model (17 PG tables/Mongo TTL/Redis keys/ER/cache rules), strict TS types, 32 endpoint fixtures, stdlib validator (`node packages/contracts/scripts/validate.mjs` → `VALIDATION OK`).
- `docs/contract-requests.md` CR-001…CR-008 reconciling prompt block vs existing ADR contracts; `docs/walkthroughs/opencode-stage0.md`.
- Root `eslint.config.js` + `.prettierrc.json` (inert until installed), `tools/` + `legacy/` + `packages/ui|config` `.gitkeep` skeleton placeholders.
- Verified no regressions: `pnpm typecheck` exit 0; `pnpm test` 15/15 passed. Docker/`make up` NOT verified (daemon socket denied, disk 100% — CR-006).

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
