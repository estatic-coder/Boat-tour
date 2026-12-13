# Decision Receipt Walkthrough (F3)

Every weather-agent decision can be verified as an untampered, ordered
record. Contracts: `contracts-v2` (`GET /decisions/{id}/receipt`,
`GET /decisions/verify-chain` in `packages/contracts/openapi.yaml`).

## How the chain works

- Each `agent_decisions` row stores `prev_hash` and `hash`.
- `hash = SHA-256(prev_hash + canonicalRow)` where `canonicalRow` is the
  sorted-key JSON (no whitespace) of
  `{ agentMode, confidence, departureId, decisionId, rationale, recommendedAction, riskScore }`.
- First entry uses `prev_hash = "GENESIS"`. Any later edit to a stored row
  breaks its own recomputation and every downstream link.
- Recommended vs executed stays visible: receipts carry `decisionAction`
  (`RECOMMENDED` / `EXECUTED` / `OVERRIDDEN`) alongside the hash proof.
  `SIMULATION` decisions are labelled via `agentMode`; a hash proves
  integrity, not that Gemini ran.

## Seeded example (5 entries, Alleppey morning departure)

Seeded by `infra/db/seed.sql` (migration `003_v2_tables.sql`); hashes below
are truncated for display — full values in DB rows / fixtures.

| # | Decision (suffix) | Mode | Score | Action | Hash (prefix) |
|---|---|---|---|---|---|
| 1 | …8901 | SIMULATION | 22 | PROCEED | `28eb0b99…` |
| 2 | …8902 | SIMULATION | 48 | MONITOR | `04afe7c6…` |
| 3 | …8903 | SIMULATION | 67 | MONITOR | `4600d6d0…` |
| 4 | …8904 | GEMINI | 84 | CANCEL (recommended) | `ccf81487…` |
| 5 | …8905 | GEMINI | 92 | CANCEL (executed) | `715ae0b3…` (tip) |

## Verify it yourself (real, runs today)

```bash
# Seeded DB chain (needs Postgres reachable; make seed first):
node infra/db/verify-hash-chain.mjs
# {"valid":true,"entriesChecked":5,"brokenAtDecisionId":null,"recomputedTipHash":"715ae0b3…"}
# CHAIN_VALID

# No DB needed — synthetic chain + tamper detection:
node infra/db/verify-hash-chain.mjs --selftest
# selftest valid-chain: valid=true checked=3 …
# selftest tampered: valid=false brokenAt=d2
# SELFTEST_OK
```

CI enforces both: `verify` job runs `--selftest`; `integration` job applies
migrations 001+002+003, seeds twice, then verifies the DB chain.

Fixtures: `decisions.receipt.verified.json` (recomputes ✅),
`decisions.receipt.tampered.json` (mutated rationale, `chainValid:false`),
`decisions.verify-chain.valid.json`, `decisions.verify-chain.tampered.json`
(`brokenAtDecisionId` = second entry).

## Honest limits

- The chain proves records weren't edited after hashing; it does not prove
  the forecast inputs were truthful (that's the risk engine + source label:
  `LIVE` vs `FIXTURE` in F1 health).
- Endpoint-backed receipts (`GET /decisions/{id}/receipt`) ship with the F3
  feature build; the verifier + seeded chain + fixtures above are real today.
