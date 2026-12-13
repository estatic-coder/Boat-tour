# Arrival Call Blast — Sequence (F11)

```mermaid
flowchart TD
    A[Boat sails route<br/>trip_progress + GPS ticks] --> B{ETA ≤ 5m OR<br/>distance ≤ 500m?}
    B -- no --> A
    B -- yes --> C[boat.approaching event<br/>+ trip.phase.changed]
    C --> D{voice_campaigns<br/>unique(departure, stop)?}
    D -- exists --> E[return existing campaign<br/>ALREADY_RUNNING]
    D -- new --> F[Create campaign<br/>providerMode from env]
    F --> G[Load CONFIRMED bookings<br/>+ consent prefs]
    G --> H{Consent + phone?}
    H -- no --> I[SKIPPED_NO_CONSENT / OPTED_OUT rows]
    H -- quiet hours --> J[SKIPPED_QUIET_HOURS rows]
    H -- yes --> K[Dial via provider interface<br/>MOCK default = SIMULATION]
    K --> L{Answer?}
    L -- DTMF 1 --> M[COMING<br/>voice.call.response.received]
    L -- DTMF 2 --> N[NEED_MORE_TIME<br/>guide alert VOICE_RESPONSE]
    L -- no answer --> O{attempts ≤ maxRetries?}
    O -- yes --> K
    O -- no --> P[SMS/push fallback queued]
    M --> Q[voice.campaign.completed<br/>counts + Grafana panels]
    N --> Q
    P --> Q
    I --> Q
    J --> Q
```

## Steps

1. **Geofence/ETA trigger** — simulator/sail tick computes distance-to-next-stop
   and ETA; crossing either threshold (config: `voice-arrival-config.schema.json`)
   emits `boat.approaching` and starts the campaign (unique per departure+stop,
   so re-triggers never double-call).
2. **Consent gate** — only bookings with `voice_call_consent=true` and a phone
   are dialled; opt-outs and no-consent guests become `OPTED_OUT` /
   `SKIPPED_NO_CONSENT` rows (visible in admin detail, never dialled).
3. **Provider interface** — `MOCK` by default (labelled `SIMULATION`
   everywhere; deterministic outcomes in demo). `LIVE` requires
   `VOICE_LIVE_ENABLED=true` + allowlist + caps, and a real provider
   returning a call id — **no real call is ever claimed from MOCK**.
4. **Webhooks** — signed status/DTMF callbacks update call rows
   idempotently; `2` (NEED_MORE_TIME) also raises a guide/admin alert.
5. **Dashboard** — per-status call counts, responses, SMS fallbacks and last
   campaign duration flow to Prometheus/Grafana (panels 15–18); guides see
   who pressed 1/2 via call-responses.
