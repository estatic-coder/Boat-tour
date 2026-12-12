# Antigravity Walkthrough — Slice 2: Live Pickup Map MFE (Workflow 2)

## Objective
Deliver `apps/mfe-live-pickup` featuring Leaflet + OpenStreetMap rendering, 3-second interpolated bus/guide position updates over SSE (with exponential backoff reconnect banner), clear UI distinction between fixed pickup pin, last reported position (`x seconds ago`), live simulated stream, and confirmed arrival, plus automatic/manual `MapFallback`.

## Files Changed
- `apps/mfe-live-pickup/src/LivePickupApp.tsx`
- `apps/mfe-live-pickup/vite.config.ts`
- `packages/ui-kit/src/components.tsx` (`Stepper`, `MapFallback`)

## Commands Run
```bash
pnpm --filter @excursions/mfe-live-pickup build
E2E_BASE_URL=http://127.0.0.1:6173 ./node_modules/.bin/playwright test --reporter=list
```

## Real Results
- `mfe-live-pickup` build: exited `0` (`dist/assets/__federation_expose_LivePickupApp-sF3TQvk_.js`, `479.15 kB`).
- Playwright Workflow 2 + Axe audit: **PASSED** (`0` serious/critical violations on Live Pickup).
- Verified both Leaflet interactive view (`docs/screenshots/wf2-pickup-map.png`, `128K`) and coordinate fallback view on tile failure (`docs/screenshots/wf2-map-fallback.png`, `157K`).

## Known Issues
- Sandbox blocks outbound `tile.openstreetmap.org` network calls; Playwright stubs a 1x1 PNG tile for the active-map test case before switching to real tile-failure testing to verify `MapFallback`.
