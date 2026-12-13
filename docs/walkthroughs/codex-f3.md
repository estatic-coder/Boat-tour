# F3 Decision receipts — partial

The objective is to verify the seven fields in the tagged canonical row.
The weather-agent implementation is in src/decisions.ts, src/main.ts,
src/health.test.ts and src/integration.ts. It uses OpenCode's ai_decisions
table and nullable migration 003 hashes. Pre-chain rows with neither hash
are excluded. Hashing covers the seven specified fields only. It does not
authenticate other fields or detect loss of the last row without a trusted
external tip.

The writer takes a PostgreSQL session advisory lock before its serializable
snapshot, checks the chain, appends a recommendation and writes its event
in one transaction. Receipt reads require admin or tourist ownership. Only
admins can verify the entire chain. The first error is identified by
brokenAtDecisionId and the one-based entriesChecked value.

Ran npm run lint, npm test and bash integration.sh in services/weather-agent.
The unit count includes F1 and F3. The integration case exercised both.

```text
✔ tagged receipt hash and tampered fixture (1.381096ms)
ℹ tests 4
ℹ pass 4
ℹ fail 0
SIMULATION verified 5 seed hashes + 5 concurrent appends, identified edited row 3
```

The seed contains synthetic model labels. No Gemini calls ran. The writer
is not wired into a scheduled or live model loop. The tagged receipt lacks
the detailed measurement, breach and tool history fields in the brief.
See CR-CODEX-011. Verification currently scans all chained decisions.
