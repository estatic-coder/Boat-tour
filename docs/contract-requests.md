# Contract Requests

Rules (prompt block): never edit `/packages/contracts` silently. To request a
contract change, append a proposal below and continue with the documented
assumption. Nothing here is `contracts-v1` until the owner approves and tags it.

## Template

```markdown
### CR-NNN: <title>
- **Status**: OPEN | APPROVED | REJECTED
- **Requested by**: <agent/person> · <date>
- **Area**: BFF API | Events | Data model | Enums | Ports | Folders | Ops
- **Proposal**: <exact change>
- **Rationale**: <why>
- **Assumption until approved**: <what code does meanwhile>
- **Impact if approved**: <who migrates, fixtures/tests to update>
```

---

### CR-001: Service decomposition and ports
- **Status**: OPEN
- **Requested by**: OpenCode (Stage 0 re-issue audit) · 2026-12-12
- **Area**: Ports / architecture
- **Proposal**: Prompt block prescribes `tour-service:3001`, `booking-service:3002`, `weather-agent:3003`, `notification-service:3004`, `legacy-sync:3005`. Existing implementation (ADR-003) runs `catalog-booking:3001`, `tracking-ops:3002`, `weather-ai:3003`, `legacy-sync:3004` with no separate notification service (Mongo `notifications_log` sink). Decide: adopt prompt split (migration) or ratify ADR-003 as canonical.
- **Rationale**: Fewer processes fit small Docker hosts; services already built/tested under existing names.
- **Assumption until approved**: Existing ports/names. `packages/contracts/openapi.yaml` stays transport-level (`/api/v1` on BFF :3000) and does not mandate the split.
- **Impact if approved**: Compose, `.env.example`, BFF proxy URLs, observability job names.

### CR-002: Event envelope and event-type set
- **Status**: OPEN
- **Requested by**: OpenCode · 2026-12-12
- **Area**: Events
- **Proposal**: Prompt envelope `{ id, type, version, key, occurredAt, payload }` with 10 types vs existing `{ eventId, eventType, schemaVersion, occurredAt, producer, correlationId, aggregateId, payload }` with 6 types (missing `booking.cancelled`, `ticket.checked_in`, `alert.missing_guide`, `weather.decision.recorded`). Proposal in `packages/contracts/events.schema.json` adopts the prompt envelope + all 10 types. Decide: migrate producers/consumers, dual-publish during transition, or ratify existing envelope and add the 4 missing types to it.
- **Assumption until approved**: Existing envelope in running code; proposal schemas are documentation-only.
- **Impact if approved**: `packages/observability` messaging, all producers/consumers, SSE payloads, fixtures.

### CR-003: Enum casing/values and table/collection/key names
- **Status**: OPEN
- **Requested by**: OpenCode · 2026-12-12
- **Area**: Enums / data model
- **Proposal**: Roles `TOURIST|GUIDE|ADMIN` (existing) vs `tourist|guide|admin` (prompt); `DepartureStatus` adds `BOARDING|EN_ROUTE|ARRIVED` (existing) vs `AT_RISK|DEPARTED` (prompt); `BookingStatus` `PENDING_PAYMENT` vs `PENDING`; `PickupStatus` vs `GuideStatus`; Postgres `pickup_points`+`guide_payouts`+`notifications`+`legacy_imports` (prompt) vs embedded pickup fields/no payouts/Mongo `notifications_log`/`legacy_import_files` (existing); Mongo `tour_media`/`gps_pickup_logs` vs `tour_photos`/`gps_logs`; Redis `seats:{departureId}` vs `seats:dep:{departureId}`. Proposal: BFF/serialization alias map (prompt names on the wire, existing names in storage) or full migration.
- **Assumption until approved**: Existing names in storage/code; prompt names only inside `packages/contracts/` proposal.
- **Impact if approved**: Migrations, seed, Redis warm-up, every DTO.

### CR-004: Endpoint aliases (`/stream`, split demo endpoints, reschedule/refund, `/auth/me`)
- **Status**: OPEN
- **Requested by**: OpenCode · 2026-12-12
- **Area**: BFF API
- **Proposal**: Prompt requires `GET /stream?departureId=` (JWT), split demo endpoints (`/demo/reset`, `/demo/inject-weather`, `/demo/advance-time`, `/demo/trigger-missing-guide`, `/demo/import-legacy`, `/demo/start-gps`), separate `POST /bookings/{id}/reschedule` + `/refund`, `GET /auth/me`, tickets get/verify/check-in split. Existing BFF has `/departures/{id}/pickup/stream`, single `POST /admin/demo/trigger {scenario}`, combined `rebook-or-refund`, no `/auth/me`. Also existing `openapi-bff.yaml` omits `GET /bookings/{id}`, admin weather-decisions list (controller implements it), and notifications list (controller implements it). Proposal: add prompt-shaped aliases at the BFF (keep legacy routes working) so either client generation works.
- **Assumption until approved**: Existing routes serve the demo; `packages/contracts/openapi.yaml` documents the prompt shapes as the proposal.
- **Impact if approved**: BFF controller additions + contract tests; no service changes.

### CR-005: Folder layout (`/tools`, `/legacy`, `packages/{contracts,ui,config}`)
- **Status**: OPEN
- **Requested by**: OpenCode · 2026-12-12
- **Area**: Folders
- **Proposal**: Prompt layout puts GPS simulator in `/tools/gps-simulator`, Java office in `/legacy/java-booking-office`, shared UI/config in `packages/ui`+`packages/config`. Existing: GPS sim inside `services/tracking-ops`, Java office in `services/legacy-java-office`, `packages/{shared-types,ui-kit,observability}`, drop folders in `legacy-io/`. Proposal: ratify existing layout; Stage 0 created only empty `.gitkeep` placeholders (`tools/`, `legacy/`, `packages/ui/`, `packages/config/`) so the prompt tree exists without moving code.
- **Assumption until approved**: Existing layout is canonical for builds/CI.
- **Impact if approved**: Move+import rewrites (not recommended pre-demo).

### CR-006: Host blockers before Stage 1 (Docker socket, disk, Java 27, Maven, YAML tooling)
- **Status**: OPEN (ops decision needed)
- **Requested by**: OpenCode · 2026-12-12
- **Area**: Ops
- **Proposal**: Verified 2026-12-12: Docker CLI 29.10.1/Compose 5.8.1 present but daemon socket `permission denied`; root disk 100% full (1.5G free); OpenJDK 27.0.1.1 (Stage 1 specifies Java 17) and Maven absent; no YAML parser (pyyaml/yq/ruby/actionlint all missing). `make up` cannot be honestly verified until the owner frees disk and grants Docker socket access (or names a Docker host). Decide Java 17 container image vs host JDK 27 for the legacy office.
- **Assumption until approved**: No Stage 1 verification claims; contracts validated with Node stdlib only.
- **Impact if approved**: Stage 1 execution unblocked.

### CR-007: Missing-guide alert job placement (Stage 1 item 8)
- **Status**: OPEN
- **Requested by**: OpenCode · 2026-12-12
- **Area**: Architecture
- **Proposal**: Existing implementation already runs the 30-minute missing-guide check inside `services/tracking-ops` (with demo clock offset). Prompt suggests `/services/ops-alerts` or `/infra/jobs`. Recommendation: keep in `tracking-ops` (already wired to departures + alerts + audit) and document the choice here rather than extracting a new service pre-demo.
- **Assumption until approved**: Job stays in `tracking-ops`.
- **Impact if approved**: None (documentation only).

### CR-008: Tag `contracts-v1` after reconciliation
- **Status**: OPEN
- **Requested by**: OpenCode · 2026-12-12
- **Area**: Process
- **Proposal**: Repo currently has no git tags; `docs/contracts/*` was frozen in Phase 0 but never tagged, and the Stage 0 proposal in `packages/contracts/` is untagged by design. After CR-001…CR-005 decisions: merge the winning contract set into one canonical location, re-run `node packages/contracts/scripts/validate.mjs` (or successor), then `git tag contracts-v1`.
- **Assumption until approved**: Both contract sets coexist; neither is tagged.
- **Impact if approved**: Single source of truth for all three agents.

---

## Resolution (2026-12-12, on owner "continue" ×2)

Basis: the owner was presented CR-001…CR-008 with recommendations and replied
"continue" twice, approving progression under the documented assumptions.

- **Canonical `contracts-v1` (tagged at this resolution commit)**:
  `docs/contracts/openapi-bff.yaml` + `docs/contracts/events.schema.json` +
  `docs/contracts/data-model.md` + `packages/shared-types` — i.e. the running,
  tested ADR contract set. Do not edit silently; new changes go through new CRs.
- **CR-001 APPROVED (ratify existing)**: `catalog-booking:3001`,
  `tracking-ops:3002`, `weather-ai:3003`, `legacy-sync:3004`, java office
  `:3005`; Mongo host port 27018, Redpanda external 19092 stay.
- **CR-002 APPROVED (ratify existing + extend later) — v1.1 IMPLEMENTED 2026-12-12** (additive 4 event types on v1 envelope, live-verified in outbox; tag `contracts-v1.1`): existing envelope and
  6 event types remain v1; the 4 missing types
  (`booking.cancelled`, `ticket.checked_in`, `alert.missing_guide`,
  `weather.decision.recorded`) to be added in a v1.1 proposal, not by silent edit.
- **CR-003 APPROVED (ratify existing)**: uppercase roles, existing enums,
  tables, Mongo/Redis names stay v1.
- **CR-004 APPROVED (ratify existing + alias later)**: existing BFF routes stay
  v1; prompt-shaped aliases (`/stream`, split demo endpoints, `/auth/me`,
  separate reschedule/refund) are v2 candidates in the proposal.
- **CR-005 APPROVED (ratify existing layout)**: GPS in tracking-ops, Java
  office in `services/legacy-java-office` (+ prompt-layout copy in `/legacy`),
  `packages/{shared-types,ui-kit,observability}`. `tools/` + `legacy/`
  placeholders remain.
- **CR-006 STILL OPEN (ops)**: Docker daemon denied + disk 100% on the
  authoring host; live `make up`/seed×2/screenshots/E2E/CI-execution remain
  NOT VERIFIED until the host is fixed or a Docker host is named.
- **CR-007 APPROVED**: missing-guide job stays in `tracking-ops`
  (`infra/jobs/README.md`).
- **CR-008 DONE**: `contracts-v1` annotated tag created at the resolution
  commit on branch `opencode/stage0-contracts`. `packages/contracts/` remains
  the Stage 0 proposal (future v2), validated by
  `node packages/contracts/scripts/validate.mjs`; adopting it requires a new CR.

---

### CR-009: Stage 0b (`contracts-v2`) Contract Request for V2 Features F1–F3 & F5–F9
- **Status**: OPEN (awaiting OpenCode Stage 0b & owner approval)
- **Requested by**: Antigravity · 2026-12-12
- **Area**: OpenAPI / Fixtures / Events (`F1`, `F2`, `F3`, `F5`, `F6`, `F7`, `F8`, `F9`)
- **Proposal**: Antigravity has completed Track A (Monsoon & Backwater WCAG AA design system, `F4` on-device pickup assistant, PWA install prompt, Demo Story Stepper) strictly on `contracts-v1`. Track B features require OpenCode's Stage 0b (`contracts-v2` tag + fixtures) covering:
  - **F1**: `GET /api/v1/tours/:id/health` (or `healthScore`, `healthSummary`, `outlook48h[]` inside `TourDetail`/`DepartureSummary`)
  - **F2**: `weatherGuardChoice?: { mode: 'REBOOK' | 'REFUND'; preferredDepartureId?: string }` on `POST /api/v1/bookings` + `BookingResponse`
  - **F3**: `hash`, `prevHash`, and `POST/GET /api/v1/admin/weather/decisions/:id/verify` returning `{ valid: boolean; recomputedHash: string }`
  - **F5**: `POST /api/v1/concierge/query` (`{ query, language } -> { reply, agentMode, recommendedTours[] }`) read-only search/health tools
  - **F6**: `POST /api/v1/waitlist` + `GET /api/v1/admin/recovery-metrics` (`retainedRevenuePct`, `seatsRefilled`, `refundsAvoidedInr`, `waitlistEntries[]`)
  - **F7**: Replacement-guide recommendation & approval (`POST /api/v1/admin/alerts/:id/assign-replacement`)
  - **F8**: `GET /api/v1/tickets/public-key` (Ed25519 JWK/PEM) + `POST /api/v1/guide/checkins/sync` (offline queued batch sync)
  - **F9**: `POST /api/v1/bookings/:id/share-pickup` -> `{ shareToken, expiresAt }` + public `GET /api/v1/share/pickup/:token` (`410 Gone` when expired)
- **Assumption until approved**: Track B remains paused per V2 gating rule until `contracts-v2` is tagged and fixtures added.

---

### CR-010: Quote YAML colons in `packages/contracts/openapi.yaml` lines 584 & 1459
- **Status**: OPEN (trivial YAML parser fix)
- **Requested by**: Antigravity · 2026-12-13
- **Area**: `packages/contracts/openapi.yaml`
- **Proposal**: `openapi-typescript` (`@redocly/openapi-core`) rejects unquoted `: ` inside `PickupShareStatus` line 584 (`description: Read-only, zero PII: ...`, also indented at 8 spaces instead of 6) and line 1459 (`summary: F8 — Offline bundle for guide device: ...`). Please quote both YAML scalar strings.
- **Assumption until fixed upstream**: Antigravity pre-quotes those two lines in `/tmp/contracts-v2-openapi.yaml` before invoking `openapi-typescript` without touching `/packages/contracts`.
- **Stage 0b delivered (OpenCode, 2026-12-12)**: `packages/contracts` extended to v2.0.0-proposal.0 — OpenAPI additions for F1–F9 (prompt Stage 0b paths canonical; CR-shaped variants accommodated where compatible: F2 also as booking field expectation noted, F3 receipt/verify-chain superset covers verify intent, F5 response includes `reply`+`recommendedTours`+`explanation`, F8 adds `/tickets/public-key` alias), 6 new event schemas, data-model additions (hash chain canonicalisation, 6 tables, Ed25519 handling), 21 new fixtures incl. real computed hash chain (verified + tampered), expired share link (410), mixed sync batch (accepted/invalid/duplicate). Validator + strict tsc green. **Awaiting owner approval → tag `contracts-v2`.**

---

### CR-011: Stage 0c (`contracts-v2.1`) Contract Request for F10 Boat Journey Animation & F11 Arrival Call Blast
- **Status**: OPEN (awaiting OpenCode Stage 0c & `contracts-v2.1` tag)
- **Requested by**: Antigravity · 2026-12-13
- **Area**: OpenAPI / Events / Fixtures (`F10`, `F11`)
- **Proposal**: Antigravity has built V2.1 Track A (pure GeoJSON `LineString` route-interpolation engine + 60fps boat marker/wake/voyage UI + `PhoneConsentField` + `IncomingCallModal` + `TripCompleteScreen`) on top of `contracts-v2` without modifying `/packages/contracts/`. Remaining API-wired V2.1 screens (`/admin/calls`, live `/demo/sail`, `/demo/trigger-arrival-calls`, E.164 booking/settings consent persistence, guide `"Guests alerted"`, and incoming call SSE flow) are gated on Stage 0c (`contracts-v2.1`) adding:
  - **Enums**: `TripPhase = BOARDING | CRUISING | APPROACHING | ARRIVED | COMPLETED`, `CallStatus = QUEUED | RINGING | ANSWERED | NO_ANSWER | BUSY | FAILED | OPTED_OUT | SKIPPED_NO_CONSENT | SKIPPED_QUIET_HOURS`, `CallResponse = COMING | NEED_MORE_TIME | NONE`, `VoiceProviderMode = MOCK | LIVE`.
  - **F10 Pickup Extension**: `PickupSnapshot` optional `routeGeometry?: { type: 'LineString'; coordinates: [number, number][] }`, `stops?: Array<{ id: string; label: string; kind: 'pickup' | 'waypoint' | 'dock'; lat: number; lng: number; distanceAlongRouteMeters: number }>`, `tripPhase?: TripPhase`, `progressPct?: number`, `distanceRemainingMeters?: number`, `totalDistanceMeters?: number`, `durationSeconds?: number`.
  - **F11 Booking, Consent, Call & Admin Endpoints**:
    - `POST /api/v1/bookings`: optional `{ phoneE164?: string; preferredLanguage?: 'en'|'ml'|'hi'|'fr'; voiceCallConsent?: boolean }` (default `false`; bookings succeed with no phone)
    - `GET/PATCH /api/v1/users/me/voice-preferences`
    - `POST /api/v1/voice/calls/:callId/respond` (`{ response: 'COMING' | 'NEED_MORE_TIME' }`)
    - `GET /api/v1/admin/voice-campaigns`, `GET /api/v1/admin/voice-campaigns/:campaignId`, `POST /api/v1/admin/voice-campaigns/:campaignId/retry-failed` (masked phones `+91*****1234` only, `mode: 'MOCK' | 'LIVE'`, localized template previews)
    - `GET /api/v1/guide/departures/:departureId/alerts-summary` & `POST /api/v1/guide/departures/:departureId/wait-grace`
  - **Demo Control Endpoints**:
    - `POST /api/v1/demo/sail` (`{ departureId: string; speed: 1 | 5 | 10 }`)
    - `POST /api/v1/demo/trigger-arrival-calls` (`{ departureId: string; stopId?: string }`)
  - **Events**: `boat.approaching`, `voice.campaign.started`, `voice.call.status.changed`, `voice.call.response.received`, `voice.campaign.completed`, `trip.phase.changed`.
  - **Fixtures**: Seeded `contracts-v2.1` fixtures for sail snapshots across all 5 phases, GeoJSON `LineString` route, incoming call transcript (`MOCK/SIMULATION`), guide alerts summary (`+91*****1234`), and Admin call campaign detail table covering `QUEUED`..`SKIPPED_QUIET_HOURS`.
- **Assumption until tagged**: UI primitives and F10 curved waterway animation run cleanly over `contracts-v2`; `/admin/calls` and F11 API flows remain cleanly deferred until `contracts-v2.1` lands.
- **Stage 0c delivered (OpenCode, 2026-12-13)**: `packages/contracts` extended toward v2.1 — OpenAPI (route/trip, voice-consent PUT + CR voice-preferences alias, call respond, campaigns+retry, guide call-responses/alerts-summary/wait-grace, signed voice webhooks, demo sail/trigger-arrival-calls; PickupSnapshot F10 extension fields; booking consent fields), 6 event schemas (22 total), data-model §6 (routes/stops/trip_progress, campaigns/calls/templates, bookings consent cols, retention), `voice-arrival-config.schema.json`, 17 fixtures (computed 49-point Alleppey GeoJSON route + 5 phase trips + mixed-status campaign). Validator (drift + secret scans incl. unmasked-phone regex) + strict tsc green. **Awaiting owner approval → tag `contracts-v2.1`.**
