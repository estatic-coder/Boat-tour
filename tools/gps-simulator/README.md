# GPS Simulator (`/tools/gps-simulator`)

Standalone TypeScript simulator publishing `pickup.location.updated` events
every ~3 s for configurable Kerala routes. This is the Stage 1 prompt-layout
tool; the in-app simulator inside `services/tracking-ops` (3 s tick, Mongo
`gps_logs`, Redis latest) remains what the demo UI consumes. See CR-005.

## Routes (JSON)
`routes/alleppey.json` (KSRTC → Finishing Point Jetty), `routes/munnar.json`
(Town Post Office → Rajamalai Base), `routes/trivandrum.json` (Thampanoor →
East Fort). Add a route by dropping `<id>.json` with ≥2 waypoints.

## Run
```bash
pnpm --filter @excursions/gps-simulator build   # needs pnpm install first
node tools/gps-simulator/dist/cli.js --route alleppey                  # stdout sink, 3 s cadence
node tools/gps-simulator/dist/cli.js --route munnar --ticks 5 --accelerated
node tools/gps-simulator/dist/cli.js --route alleppey --redpanda localhost:9092 --topic pickup.location.updated
```

Guide lifecycle: `NOT_STARTED` (optional lead-in) → `EN_ROUTE` → `ARRIVED`
(auto-stop). Event shape is the Stage 0 proposal envelope
(`packages/contracts/events.schema.json`); tracking-ops speaks the existing
`eventId/eventType` envelope — reconciliation is CR-002.

Honesty note: Redpanda publishing is **not verified** until a broker runs
(`docker compose up redpanda`); the stdout cadence and interpolation tests
are verified locally by unit tests + timed CLI runs.
