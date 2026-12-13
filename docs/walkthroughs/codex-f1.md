# F1 Departure health

The split NestJS weather-agent service serves GET /api/v1/departures/{departureId}/health.
Files include service configuration, Dockerfile, src/main.ts, src/forecast.ts,
src/thresholds.ts, src/risk.ts, src/health.ts, src/health.test.ts,
src/integration.ts and integration.sh.

The deterministic engine preserves the existing risk point weights and
thresholds. A hard breach displays AT_RISK, a monitor breach displays WATCH,
and other readings display GO. The score is capped at 100. Labels include
limits. The outlook begins at the current UTC hour when the departure is
within 48 hours and at the departure hour otherwise. Partial or failed
marine and weather responses fall back together to FIXTURE. No model
changes the score. X-Agent-Mode reports SIMULATION.

Ran npm run lint, npm test and bash integration.sh with OpenCode migration
003 and seed. The HTTP benchmark used Node fetch with performance.now,
one warm-up, 100 sequential requests including JSON parsing, nearest-rank
p95 and loopback NestJS. The fixture provider never contacted Open-Meteo.

```text
SIMULATION warm GET /departures/:id/health, Node fetch, n=100, p95 ms 1.06
✔ SIMULATION seeded HTTP health, Redis TTL and outbox transitions (216.600042ms)
ℹ tests 1
ℹ pass 1
ℹ fail 0
```

First observation sets a Redis baseline. Only subsequent level changes
write to the Postgres outbox. The test exercised GO, AT_RISK, another
AT_RISK and GO, with exactly two event rows. Losing the initial Redis
baseline before the first transition can suppress that transition.
No live provider, Redpanda relay, BFF latency or search benchmark was tested.
OpenCode has a separate implementation on master under weather-ai. The
Codex service has not replaced it in the shared Compose deployment.

Ran docker build -t excursions-weather-agent:codex . in services/weather-agent.
The build reported six npm dependency findings, five moderate and one high.

```text
Successfully built 2681e5debbf1
Successfully tagged excursions-weather-agent:codex
```
