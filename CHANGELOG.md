# Changelog

All notable changes to this project will be documented in this file.

## [0.2.0] - 2026-12-12
### Added
- Full `pnpm` monorepo (`apps/web-shell`, `apps/mfe-tour-search`, `apps/mfe-live-pickup`, `apps/mfe-guide-checkin`, `apps/bff`, `services/catalog-booking`, `services/tracking-ops`, `services/weather-ai`, `services/legacy-sync`, `services/legacy-java-office`, `packages/*`).
- Docker Compose topology (`docker-compose.yml`), `Makefile` (`up`, `down`, `demo`, `test`), Postgres + MongoDB init scripts, and `.env.example`.
- Deterministic Vitest suite (`apps/*/test/*.test.ts`, `services/*/test/*.test.ts`), Playwright E2E spec (`tests/e2e/workflows.spec.ts`), and GitHub Actions CI (`.github/workflows/ci.yml`).
- Submission pack (`README.md`, `docs/submission/ppt-outline.md`, `docs/submission/voice-script.md`, `docs/submission/final-checklist.md`, `docs/walkthroughs/slices-0-to-7.md`).
- OpenRouter + Google AI Gemini tool-calling adapter with labelled `SIMULATION` fallback in `services/weather-ai`.

## [0.1.0] - 2026-12-12
### Added
- Phase 0 planning docs, `AGENTS.md`, and frozen contracts (`openapi-bff.yaml`, `events.schema.json`, `data-model.md`).
