# Slice 2 Walkthrough — Live Pickup Map (Workflow 2)

- **Objective**: 3 s Kerala route GPS simulator, MongoDB `gps_logs` + Redis latest cache, BFF SSE stream, `mfe-live-pickup` Leaflet + OSM map with `Not started` / `En route` / `Arrived` statuses, distinct markers (pickup point, last reported GPS, confirmed arrival), and tile-error fallback card.
- **Files Changed**: `services/tracking-ops/src/tracking-ops.service.ts`, `services/tracking-ops/src/tracking-ops.controller.ts`, `apps/bff/src/bff.controller.ts`, `apps/mfe-live-pickup/src/LivePickupApp.tsx`.
- **Commands Run**: `pnpm --filter @excursions/mfe-live-pickup typecheck && pnpm --filter @excursions/mfe-live-pickup build`.
- **Actual Results**: TypeScript check and Vite Module Federation bundle build succeeded (`remoteEntry.js` + `LivePickupApp` chunk generated).
- **Known Issues**: Live SSE + Leaflet browser rendering not verified in sandbox (no Docker/Chromium).
