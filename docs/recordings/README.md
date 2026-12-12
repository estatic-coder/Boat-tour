# Verification Recordings & Manual 3-Minute Demo Recording Guide

## Automated Recordings Present on Disk
- [wf1-walkthrough.webm](file:///home/zeraphynx/Projects/excursions-platform/docs/recordings/wf1-walkthrough.webm) (`429K`) — Automated Chromium capture recorded by `tests/e2e/workflows.spec.ts` running against `VITE_API_MODE=mock` (no voiceover audio; covers Workflow 1 desktop `1280x800` search -> book -> QR ticket + responsive `390x844` check).

## Not Yet Recorded
- **Full 3-minute voiced live walkthrough against `VITE_API_MODE=real` + Docker Compose (`make up && make demo`)**: Not yet recorded because frontend verification was kept in `VITE_API_MODE=mock` per instructions and the sandbox has no audio capture device.

## Exact Manual OBS Recording Steps (Linux / Arch)
1. Start the full stack from `/home/zeraphynx/Projects/excursions-platform`:
   ```bash
   make up && make demo
   ```
   Confirm `http://localhost:5173` loads with `VITE_API_MODE=real`.
2. In OBS Studio (1920x1080 or 1280x800, 30 fps, MP4/MKV output + microphone input):
   - **0:00–0:35 (Workflow 1)**: Sign in as `tourist@demo.test`, filter Alleppey / Boat, book *Alleppey Sunrise Backwater Boat* (1 seat), complete idempotent payment, display full HMAC QR pass and switch briefly to responsive mobile width (`390px`).
   - **0:35–1:10 (Workflow 2)**: Open *Live Pickup*, trigger GPS simulation from the Admin Demo Control Panel (or `Start GPS`), watch 3-second marker interpolation from `NOT_STARTED` -> `EN_ROUTE` -> `ARRIVED`, and toggle *Simulate Tile Failure* to demonstrate `MapFallback`.
   - **1:10–2:00 (Workflow 3)**: As Admin (`admin@demo.test`), click `Inject RAIN` in Demo Control Panel, show Weather AI (`SIMULATION` or `GEMINI` badge, deterministic thresholds, tool-call timeline, `EXECUTED` decision). Switch back to Tourist, inspect cancellation banner, click one-tap `Reschedule to ...` and confirm updated QR pass.
   - **2:00–2:30 (Workflows 4 & 5)**: Open Admin *Alerts* (missing-guide alert after advancing time `+25m`), trigger *Import Legacy CSV* showing valid/duplicate/dead-letter counts, and sign in as Guide (`guide@demo.test`) to verify QR gate scan outcome (`VALID` -> `ALREADY_CHECKED_IN` replay rejection).
3. Save final `.mp4` / `.webm` into `docs/recordings/` and update [final-checklist.md](file:///home/zeraphynx/Projects/excursions-platform/docs/submission/final-checklist.md).
