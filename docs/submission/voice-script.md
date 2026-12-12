# 3–4 Minute Demo Voice Script (Synced to Demo Control Panel)

**Total Runtime**: ~3 minutes 10 seconds · **Pre-condition**: `make up && make demo` completed; browser open at `http://localhost:5173`.

---

### [0:00 – 0:35] Search, Book & Instant QR Pass (Workflow 1)
> "Hi everyone! Tourists booking local boat trips or hikes in Kerala often struggle with seat uncertainty and vague pickup points. Here in our federated Tour Search MFE, I'll sign in as a tourist, filter for same-day tours, and search **Alleppey**. Behind the scenes, Postgres and Redis serve live availability—only 3 seats left on the morning backwater boat. I select 1 seat, pay via our idempotent mock UPI checkout—backed by an atomic Redis Lua seat decrement—and immediately receive a compact, HMAC-signed QR boarding pass with zero personal data inside."

### [0:35 – 1:10] Live Pickup Map & Arrival Confirmation (Workflow 2)
> "Next, instead of guessing which jetty the pickup shuttle is at, I tap **Track Live Pickup Map**. Using our Admin Demo Control Panel, I trigger **Start Live Bus**. Every 3 seconds, our tracking service emits GPS waypoints into MongoDB, Redis, and Redpanda, streaming via SSE to Leaflet. Notice the UI clearly separates the fixed **Pickup Point**, the moving **Last Reported Location**, and **Confirmed Arrival**—plus an automatic coordinate fallback card if map tiles drop. I'll click **Bus Arrived**, and the status transitions cleanly to **Arrived**."

### [1:10 – 2:00] Weather AI & One-Tap Reschedule (Workflow 3)
> "Now let's simulate sudden monsoon weather. In the Demo Control Panel, I click **Inject Alleppey Rain**. Our Weather AI agent runs through five strict schema-validated tools: it fetches marine/rain telemetry, runs our deterministic boat risk engine—never letting an LLM guess safety thresholds—and because the hard squall threshold is breached and policy permits, cancels the departure and persists the full tool trace and rationale, clearly badged with its execution mode (`GEMINI` or `SIMULATION`). Switching back to the tourist view, the traveller immediately sees the cancellation banner with ranked compatible alternatives—never auto-moved—and clicks **1-Tap Rebook** to get a fresh QR ticket."

### [2:00 – 2:35] 30-Minute Missing-Guide Alert & Legacy Java CSV Sync (Workflows 4 & 5)
> "For operations reliability, watch two more safeguards. First, I click **+25m Clock** to fast-forward demo time: our Trivandrum walk now starts within 30 minutes with no guide check-in, firing a critical `MISSING_GUIDE_30M` alert and audit log entry. Second, local booking offices still run on-prem Java CSV batches. Clicking **Java Legacy CSV Sync** triggers our Java office simulator to export a CSV batch; `legacy-sync` deduplicates by SHA-256 checksum, upserts valid walk-in bookings idempotently on `external_ref`, and routes a malformed negative-seat row straight to the **Dead-Letter Log**."

### [2:35 – 3:05] Wrap-Up
> "Every piece—three Vite Module Federation MFEs, NestJS BFF with server-side RBAC, Postgres transactional outbox to Redpanda, MongoDB, Redis Lua, Weather AI, and Legacy Java integration—runs cleanly in Docker Compose with full offline fallbacks. Thank you!"
