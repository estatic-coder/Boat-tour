# Codex integration walkthrough

## Objective and scope

Run the split services and federated client on the Codex branch using the tagged V2 interfaces, OpenCode migrations 001–003, seed SQL, Redpanda and the existing legacy importer. All weather scenarios below ran in **SIMULATION** with deterministic fixtures. The browser spoke to the real gateway. Payment was mocked.

## Run locally

Use the Codex worktree. The root Compose project still targets the combined architecture. Stop conflicting services on the demo ports before launching the separate project. Supply DEMO_PASSWORD, DB_PASSWORD, JWT_SECRET, QR_HMAC_SECRET and QR_ED25519_PRIVATE_KEY_PEM through the environment. For a disposable demo in a fresh shell the commands below generate temporary keys and read the demo password without echoing it. Reuse the same keys across restarts of a persistent installation.

```bash
cd services/bff
read -rs -p 'Demo password: ' DEMO_PASSWORD
export DEMO_PASSWORD
export DB_PASSWORD="$(openssl rand -hex 24)"
export JWT_SECRET="$(openssl rand -hex 32)"
export QR_HMAC_SECRET="$(openssl rand -hex 32)"
export QR_ED25519_PRIVATE_KEY_PEM="$(openssl genpkey -algorithm ED25519 | awk '{printf "%s\\n",$0}')"
export DEMO_MODE=true DEMO_RESET_ENABLED=true WEATHER_MODE=fixtures_only AUTO_CANCEL=true
export GEMINI_API_KEY='' GEMINI_MODEL=''
export COMPOSE_PROJECT_NAME=kerala-codex-demo COMPOSE_FILE=compose.yaml:compose.web.yaml
docker compose up -d --build --wait
```

Open http://localhost:5173, select Demo Sign In, enter the demo password and choose a role. Use separate browser contexts for the three roles. Select tomorrow if today's departures have ended. Choose a scheduled boat with inventory, save a Weather Guard preference, and retain the QR. The admin story endpoint starts GPS on the earliest future boat with inventory, triggers the guide alert and injects rough seas in that order. Verify the target before presenting. The traveller must confirm the change. Use another active booking for check-in. Import sample_java_export.csv last. Run `docker compose down` from the same shell when finished.

## Verification commands

Run from the worktree with workspace dependencies and Chromium installed. The integration scripts create isolated projects and remove their own volumes. They require Docker Compose access.

```bash
for service in booking-service tour-service weather-agent notification-service bff
do
  (cd services/"$service" && npm ci --ignore-scripts && npm test && npm run lint)
done
for service in booking-service weather-agent notification-service
do
  (cd services/"$service" && bash integration.sh)
done
node_modules/.bin/tsc -p packages/shared-types
node_modules/.bin/tsc -p packages/ui-kit
for app in web-shell mfe-tour-search mfe-live-pickup mfe-guide-checkin
do
  node_modules/.bin/tsc -p apps/"$app"
done
(cd services/bff && VERIFY_WEB=true VERIFY_BROWSER=true bash verify.sh)
```

## Files, observed results and limitations by slice

| Slice | Implementation and tests | Observed result and limitation |
| --- | --- | --- |
| 1 Booking | services/booking-service/src including bookings, seats, replay, payment, payouts, checkin and integration | Compose passed 16 Redis and unit tests plus 9 Postgres tests. Standalone npm test skips the Redis group. No live funds moved. |
| 2 Catalog | services/tour-service/src/catalog.ts and service.test.ts | Two unit tests passed. Gateway checked inventory immediately after booking. Mongo supplies media and rating summaries. Admin catalog editing awaits a contract. |
| 3 Events | services/notification-service/src/events.ts, integration.ts, transaction.ts and main.ts | Relay retry and concurrent duplicate delivery passed. The split consumer also listens to per-event topics for the existing importer. Trace context uses a 24-hour Redis entry and Kafka headers. |
| 4 BFF | services/bff/src, Dockerfiles, Compose files, verify.sh and verify.mjs | Two policy tests passed. The HTTP test checks RBAC, validation, rate limits, stream ownership, cancellation delivery and story reset. The gateway serves the supplied YAML with its upstream parsing issue. |
| 5 Weather and F1 | services/weather-agent/src including forecast, agent, model, health, thresholds and risk | Seven weather unit tests across F1/F3/F5 plus one integration suite passed. Weather values come from fixtures for these runs. The LLM cannot change the score. |
| F2 | booking-service/src/guard.ts, notification-service/src/events.ts, packages/ui-kit/src/api/client.ts and TourSearchApp.tsx | Missing confirmation returned 400. The booking remained confirmed before the explicit refund. Matching filters language, seat count, category, a 48-hour time window and a 25 km pickup radius. The last two limits are implementation assumptions. |
| F3 | weather-agent/src/decisions.ts and actions.ts | Verified seed hashes and concurrent appends. Edited and reordered canonical rows failed verification. Only the tagged seven fields are hashed. The response identifies a broken decision by ID. |
| F4 | LivePickupApp.tsx and App.tsx | Wired authenticated requests to the existing frontend. The device estimate belongs to Antigravity. No tourist coordinates were added to requests. |
| F5 | weather-agent/src/concierge.ts | Read-only tool allowlist, fabricated IDs and Malayalam, Hindi and French fixtures passed. No live Gemini calls. |
| F6 | booking-service/src/waitlist.ts and integration.ts | FIFO holds, expiry, replay and SQL metrics passed. Active-trip cancellation policy is pending. |
| F7 | bff/src/recovery.ts and operations.ts | Language filtering and repeated approval passed. Proximity uses the last scheduled pickup, so it is an estimate. |
| F8 | booking-service/src/ticket.ts and checkin.ts, GuideCheckinApp.tsx, offline-verify.ts and bff/browser.mjs | Tested overlapping keys, expiry, tamper, wrong departure, replay, mixed batches and a mobile browser offline scan. A browser must load a current bundle before losing connectivity. The bundle contains one current public key. The server can also accept previous keys. |
| F9 | bff/src/recovery.ts and verify.mjs | Expiry, rotation and privacy passed. Reissuing a link revokes the previous link. The response includes tagged tour and departure metadata. |
| 6 Notifications | notification-service/src/channels.ts, events.ts and service.test.ts | Four tests passed. Stored in-app, mock SMS and push rows. Mongo holds mock email. Gemini may supply a greeting while factual copy stays templated. Live provider delivery and the admin email view are unverified. |
| Legacy and client | bff/legacy.mjs, shell.mjs, browser.mjs, compose.web.yaml, web-shell/src/AdminOpsViews.tsx and the shared API client | Imported two rows and rejected one. Duplicate checksum did not debit seats twice. The sample CSV exercised the real importer. No Java-office export process was exercised. |

## Real test output

```text
ℹ pass 16
ℹ fail 0
  ✔ 50 requests for two seats leave both stores at zero (67.915615ms)
  ✔ payment rollback and failure audit (5.649847ms)
  ✔ reschedule conserves seats, refunds difference, and replays once (16.161629ms)
  ✔ FIFO holds, expiry, idempotent acceptance and recovery metrics (23.473826ms)
ℹ pass 9
ℹ fail 0
SIMULATION verified 5 seed hashes + 5 concurrent appends, identified edited row 3
ℹ pass 1
ℹ fail 0
SIMULATION alternatives filter capacity and language and preview without moving the guest
✔ relay retries after failure and concurrent duplicate delivery has one durable effect (63.476401ms)
ℹ pass 1
ℹ fail 0
```

The last full run used `VERIFY_WEB=true VERIFY_BROWSER=true bash verify.sh` in services/bff. Node fetch made 100 sequential warm requests per endpoint against seeded local data and used the 95th sorted value. This measures a local demo with the cache populated.

```text
Node fetch n=100 /tours?date=2026-12-14&category=BOAT p95 ms 4.12
Node fetch n=100 /departures/44444444-4444-4444-8444-444444444402/health p95 ms 5.85
SIMULATION cancellation → Redpanda → SSE and refund preview → confirmed refund
Ed25519 bundle and mixed batch replay passed
Pickup link expiry, rotation and privacy passed
Language filtering and repeated guide approval passed
Rate limiting and isolated seed reset passed
Admin story GPS, alert, SIMULATION cancellation and reset passed
✔ SIMULATION through isolated BFF (2271.996924ms)
ℹ pass 1
ℹ fail 0
Browser Weather Guard preview, SSE, receipt and confirmed refund passed
390px Chromium real login, booking, pickup, offline tamper rejection, replay and sync passed
✔ 390px guide with real V2 client and offline Web Crypto (2593.528491ms)
ℹ pass 1
ℹ fail 0
Admin document width 390
Guide document width 390
Tourist document width 390
✔ Federated real shell at 390px signs in and loads admin, guide and tours (1881.275416ms)
ℹ pass 1
ℹ fail 0
✔ OpenCode CSV import, invalid row, checksum replay and seat invalidation (1131.500637ms)
ℹ pass 1
ℹ fail 0
```

The API test, Vite-mounted guide test, federated shell test and importer test each ran once. The offline scan test uses the admin role on the guide screen to cover a trip outside the seeded guide's assignment. The shell test signs in separately with the guide role. The width checks cover landing pages. They do not establish usability for every screen, camera operation, physical hardware, offline cold start or a timed three-minute presentation.

## Remaining work and handoff

- OpenCode should review CR-CODEX-011 through CR-CODEX-013, the environment example, and root Compose cutover. The owner's confirmation choice and the requested demo story are implemented ahead of formal schema publication. The split gateway targets the existing migrations. No contracts, SQL migrations, seed data or root deployment files were edited for these changes.
- Live Gemini, Open-Meteo and web push were not exercised. The weather model can request evidence. Policy owns cancellation, the notification path prepares alternatives, and the traveller's authenticated booking action owns execution. The model has no direct write tools. Separate agent_tool_calls storage is absent in the applied schema. Calls are embedded in ai_decisions.
- Mongo mock email does not have an approved channel in the admin API. VAPID delivery requires preconfigured subscriptions. A delivery interruption after provider acceptance and before the database commit can cause push redelivery.
- The build reported npm dependency warnings including a critical finding. No automatic dependency rewrite was applied. Review before deployment. The Docker build also needs disk headroom.
- No screen capture, production deployment, complete timed rehearsal, or platform-wide validation is claimed.
