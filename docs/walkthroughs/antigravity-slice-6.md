# Antigravity Walkthrough — Slice 6: Hardening, RBAC, PWA Offline Support & Automated Verification

## Objective
Add server-mirrored client `RoleRouteGuard` with RBAC enforcement check, installable PWA (`manifest.webmanifest`, `icon.svg`, `sw.js`) with offline shell + saved QR pass caching and offline banner, complete deterministic Playwright E2E + `@axe-core/playwright` audit across 5 key screens, and confirm Vitest + typecheck + lint.

## Files Changed
- `apps/web-shell/public/manifest.webmanifest`, `apps/web-shell/public/icon.svg`, `apps/web-shell/public/sw.js`
- `apps/web-shell/index.html`, `apps/web-shell/src/main.tsx`, `apps/web-shell/src/App.tsx`
- `playwright.config.ts`, `tests/e2e/workflows.spec.ts`

## Commands Run & Real Results
- `pnpm -r --if-present typecheck` -> exited `0` (all 11 packages)
- `pnpm -r --if-present lint` -> exited `0` (all 11 packages)
- `pnpm test` (`vitest run`) -> `Test Files 7 passed (7)`, `Tests 23 passed (23)` (`Duration 880ms`)
- `E2E_BASE_URL=http://127.0.0.1:6173 ./node_modules/.bin/playwright test --reporter=list` -> **`4 passed (6.1s)`**:
  1. Workflow 1 (Desktop `1280px` & Mobile `390px`: Search -> Book -> QR Ticket + Axe Audit on Explore Tours & QR Ticket)
  2. Workflow 2 (Live Pickup Map, Simulated GPS & `MapFallback` + Axe Audit on Live Pickup)
  3. Workflow 3 (Inject Rain -> Notification -> One-Tap Reschedule -> Booking Updated + Axe Audit on Admin Weather Ops)
  4. Role Guard (`tourist` blocked on `/admin/weather` showing `rbac-forbidden`) & Guide Check-In Screen + Axe Audit

## Known Issues
- All Playwright checks ran with `VITE_API_MODE=mock` against local `vite preview` servers on `127.0.0.1:6173..6176`.
