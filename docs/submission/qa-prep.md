# Judge Q&A Prep — honest answers

## What is real, simulated, or not built?

| Area | Real (live-verified) | Simulated / labelled | Not built yet |
|---|---|---|---|
| Booking + QR pass | Atomic Redis Lua seats, idempotent payment, HMAC QR, single-use check-in | Payment gateway is a mock (by design, no real money) | F8 Ed25519 offline verify on devices (contracts tagged) |
| Live pickup | 3s GPS simulator → Mongo/Redis/Redpanda → SSE map + tile fallback | GPS positions are simulated vehicles (labelled in UI/demo) | F9 share links (contracts + fixtures ready) |
| Weather AI | Deterministic risk engine, hard thresholds, decision persistence, hash-chained receipts (seeded + verifier) | Agent runs in labelled `SIMULATION` without a Gemini key; live Open-Meteo with fixture fallback | F1 health-score endpoint, F5 concierge (contracts tagged) |
| Legacy bridge | Real Java office CSV export/import, checksum dedupe, dead-letters | Java office is a simulator of an on-prem system (by design) | — |
| Ops | Prometheus/Grafana live, CI 5/5 green, CDC real event consumed | Recovery numbers in slides are **seeded demo data**, labelled as such | F6/F7 workflows (contracts + seed ready) |

## Likely questions

**“Can the AI hallucinate a cancellation?”**
No. Scores come from a deterministic TypeScript risk engine over measured
or fixture weather. The agent only explains/persists; hard-threshold policy
gates execution, soft breaches are recommend-only, and rebook/refund needs
the traveller's tap. Every decision carries a hash-chained receipt.

**“What happens without internet / Gemini / maps?”**
Labelled degradation everywhere: `SIMULATION` agent on the same tools, fixture
weather, Leaflet tile-error fallback card, persisted mock notification sink.
The demo runs fully offline-capable via `make up && make demo`.

**“How do you stop overselling the last seats?”**
Atomic Redis Lua decrement + compensation on payment failure, Postgres
`CHECK (seats_remaining >= 0)`, concurrency test (10 buyers / 2 seats →
exactly 2 succeed). Verified in the unit suite.

**“Is my location tracked?”**
No tourist location is stored (F4 works on-device; GPS streams are
guide/bus-side). Share links (F9) are hashed, expiring, read-only, zero-PII.

**“Why Ed25519 for QR in V2?”**
HMAC needs the shared secret on every verifying device — unsafe for offline
guide devices. Ed25519 lets devices verify with the public key only; the
private key stays server-side. Rotation via `kid` in the payload.

**“What would you cut with half a day left?”**
Cut order is pre-agreed: F9 → F5 → F7 → F8 → F6, then P1 polish. P0 flows
(book, pickup, weather swap/refund, legacy import) are never faked or cut.

## V2.1 additions

**“Are the arrival calls real?”**
No — and the product says so. `providerMode` is `MOCK` by default: calls are
simulated in-process, labelled `SIMULATION` in UI/logs/API, and never return
a real provider call id. `LIVE` requires the provider integration plus
`VOICE_LIVE_ENABLED=true` and an allowlist; until a provider is configured
the system stays MOCK even if the flag is set (with a warning log).

**“What about consent and DND (quiet hours)?”**
Only booking holders with `voiceCallConsent=true` and a phone on file are
dialled. Opt-outs and no-consent guests are recorded as
`OPTED_OUT`/`SKIPPED_NO_CONSENT` and never called; quiet hours (default
21:00–07:00, configurable) skip unless the departure itself is in the window.
Phones are encrypted at rest, shown only masked (`+91*****1234`), and deleted
30 days after the trip.

**“What happens at 200 guests?”**
Campaigns are capped per campaign and per day, dialled in bounded-concurrency
batches, and idempotent per (departure, stop) — re-triggers never double-call.
No-answers retry at most twice, then fall back to SMS/push. The mock dialler
is deterministic, so load behaviour is testable without telephony spend.
