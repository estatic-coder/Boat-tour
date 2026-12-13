# F2 Weather Guard preferences — partial

The objective is to save an owner's fallback without consenting to any
transaction. The booking service implements POST and PUT on the tagged
weather-guard path. See src/guard.ts, api.ts, bookings.ts, storage.ts,
checkin.ts, integration.ts and compose.test.yaml.

Ran npm run lint, npm run build and bash integration.sh --image in
services/booking-service on the OpenCode seed. Selected output follows.

```text
✔ Weather Guard preferences never authorize a mutation (8.567489ms)
✔ OpenCode SQL fixtures in isolated Compose (229.301181ms)
ℹ tests 8
ℹ pass 8
ℹ fail 0
```

The service test covers admin and nonowner rejection, an updated preference,
an injected cancelled status in the isolated database, blocked move and
refund, unchanged booking and payment count, and conserved seats. The
notification preview and confirmation path are incomplete. All guarded
execution is blocked pending the owner-selected confirm field in CR-CODEX-012.
Unguarded baseline mutations retain the existing contract.
