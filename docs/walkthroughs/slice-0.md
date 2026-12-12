# Slice 0 Walkthrough — Walking Skeleton

- **Objective**: Monorepo (`pnpm` workspaces), `docker-compose.yml`, `Makefile`, Postgres/Mongo/Redis init + Kerala seed data, NestJS BFF + `catalog-booking`, `web-shell` + `mfe-tour-search` (Module Federation) + Admin Demo Control Panel.
- **Files Changed**: `package.json`, `pnpm-workspace.yaml`, `docker-compose.yml`, `Makefile`, `.env.example`, `infra/postgres/init.sql`, `infra/mongo/init.js`, `infra/docker/Dockerfile.node`, `infra/docker/Dockerfile.frontend`, `packages/shared-types/*`, `packages/observability/*`, `packages/ui-kit/*`, `services/catalog-booking/src/seed.ts`, `apps/bff/src/*`, `apps/web-shell/src/*`, `apps/mfe-tour-search/src/*`.
- **Commands Run**: `pnpm typecheck`, `pnpm lint`, `pnpm build` (all 12 workspace packages passed, exit `0`).
- **Actual Results**: `web-shell` and `mfe-tour-search` Vite Module Federation bundles built cleanly (`remoteEntry.js` generated); `Dockerfile.node` builds `shared-types`, `observability`, and target service.
- **Screenshots / Live Runtime**: Not captured; `make up` and `make demo` are **NOT VERIFIED** because Docker (`docker.sock`) is unavailable in this sandbox.
- **Known Issues**: Requires Docker host to execute `make up && make demo`.
