# Changelog

All notable changes to this project will be documented in this file.

## [0.2.1] - 2026-12-12
### Fixed
- Included `@excursions/observability` build step in `infra/docker/Dockerfile.node` so all NestJS containers resolve `@excursions/observability/dist`.
- Added federated MFE source globs (`../mfe-*/src/**/*.{ts,tsx}`) to `apps/web-shell/tailwind.config.js` so all MFE Tailwind utility styles bundle in the host shell.
- Switched NestJS controller Zod validation to `.safeParse()` returning HTTP `400 Bad Request`.

### Added
- Expanded deterministic Vitest suite to 11 tests across 4 files (adding `Idempotency-Key` booking replay, `overrideDecision` admin override, and `LegacySyncService` SHA-256/`external_ref` idempotency tests).
- Verified `LegacyOfficeServer.java` live HTTP `/health` and `/export-batch` CSV generation locally.
- Individual slice walkthroughs (`docs/walkthroughs/slice-0.md` through `slice-7.md`).

## [0.2.0] - 2026-12-12
### Added
- Full `pnpm` monorepo, Docker Compose stack, MFEs, BFF, 4 NestJS services, Java office simulator, CI workflow, Playwright E2E spec, and Submission Pack.

## [0.1.0] - 2026-12-12
### Added
- Phase 0 planning docs, `AGENTS.md`, and frozen contracts (`openapi-bff.yaml`, `events.schema.json`, `data-model.md`).
