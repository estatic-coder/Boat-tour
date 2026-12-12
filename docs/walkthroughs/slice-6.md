# Slice 6 Walkthrough — Hardening, CI & E2E

- **Objective**: Server-side JWT + RBAC enforcement tests, Zod `400 Bad Request` validation handling, Redis rate-limiting, CORS, GitHub Actions CI, and Playwright E2E spec for Workflows 1 & 3. *(Per approved 12-hour scope cuts: Debezium CDC, Prometheus/Grafana stack, and Semgrep/Trivy containers were cut.)*
- **Files Changed**: `apps/bff/src/auth.ts`, `apps/bff/test/auth.test.ts`, `apps/bff/test/bff.test.ts`, `tests/e2e/workflows.spec.ts`, `.github/workflows/ci.yml`, `services/*/src/*.controller.ts`.
- **Commands Run**: `pnpm test` (`apps/bff/test/auth.test.ts`, `apps/bff/test/bff.test.ts`).
- **Actual Results**: `auth.test.ts` (1/1 RBAC guard test) and `bff.test.ts` (1/1 all 6 demo trigger routes + rate-limit `429`) passed; `.github/workflows/ci.yml` includes `verify` + `security-scans` (Gitleaks + Trivy).
- **Known Issues**: Playwright E2E (`tests/e2e/workflows.spec.ts`) authored but **NOT VERIFIED** (no Chromium or running Compose stack in sandbox).
