# Walkthrough — OpenCode Stage 0 (contracts proposal + environment audit)

- **Agent**: OpenCode (platform / legacy / docs)
- **Branch**: `opencode/stage0-contracts` (from `master` @ `8f21340`)
- **Date**: 2026-12-12

## Objective

Stage 0 per prompt: inspect repo/environment, create monorepo skeleton +
`/packages/contracts` (OpenAPI, event schemas/types, data model, risk/agent
schemas, fixtures) + docs (`implementation-plan`, `task-list`, `architecture`,
`technical-decisions`, `contract-requests`), then **STOP for owner approval**.
No `contracts-v1` tag in this slice.

## Key finding (honest baseline)

The repo is **not greenfield**. `master` already contains Slices 0–7 under a
different, ADR-documented convention set (`docs/contracts/*` +
`packages/shared-types`, merged services, uppercase roles, 6 event types).
Per prompt rule 2 ("never edit contracts; propose in
`docs/contract-requests.md`"), the prompt-shaped contract set was created as a
**non-destructive proposal** in `packages/contracts/`; existing contracts and
code were not modified. All divergences are logged as CR-001…CR-008.

## Environment (verified this session)

| Item | Result |
|---|---|
| OS | Arch Linux rolling, kernel `7.3.6-arch1-2`, x86_64 |
| Docker | CLI `29.10.1`, Compose `5.8.1` — **daemon socket permission denied** (`docker info` fails) |
| Node / pnpm / npm | `v26.13.1` / `12.25.1` / `12.2.3` |
| Java / Maven | OpenJDK `27.0.1.1` (Stage 1 specifies 17); `mvn` **not found** |
| Python | `3.14.10`; no `pyyaml`/`jsonschema` |
| Git | `2.56.1`, branch was `master`, no tags (`contracts-v1` does not exist) |
| Disk / RAM | **100% full, 1.5G free** / 14Gi RAM (10Gi used), 32 cores |
| Secrets hygiene | `.env` exists locally but is **not tracked** (`git ls-files` shows only `.env.example`) |

## Files changed (this slice only)

- `packages/contracts/package.json`, `openapi.yaml` (32 prompt paths), `events.schema.json` (10 event types, envelope `{id,type,version,key,occurredAt,payload}`), `risk-thresholds.schema.json`, `agent-decision.schema.json`, `data-model.md` (17 PG tables, Mongo TTL collections, Redis keys, Mermaid ER, cache rules), `src/index.ts` (strict TS types, no `any`), `fixtures/*.json` (32 files), `scripts/validate.mjs`, `README.md`.
- `docs/contract-requests.md` (new; template + CR-001…CR-008).
- `docs/walkthroughs/opencode-stage0.md` (this file), `docs/task-list.md` (audit note), `CHANGELOG.md` (Unreleased entry).
- Root skeleton additions: `eslint.config.js`, `.prettierrc.json` (inert until eslint/prettier installed — see CR-006), `tools/.gitkeep`, `legacy/.gitkeep`, `packages/ui/.gitkeep`, `packages/config/.gitkeep`.
- Untouched: `docs/contracts/*`, `packages/shared-types/*`, all app/service code.

## Commands run (real results)

```text
$ node packages/contracts/scripts/validate.mjs
VALIDATION OK: 32 fixtures parsed; 3 JSON schemas parsed; openapi.yaml structural lint passed (32 required paths, 10 event types).
NOTE: openapi.yaml was linted structurally (no YAML parser on host); JSON artifacts were fully parsed.

$ ./node_modules/.bin/tsc --noEmit --strict --target ES2022 --module NodeNext --moduleResolution NodeNext packages/contracts/src/index.ts
TSC_STRICT_OK   (after fixing EventEnvelope constraint extends object; first run failed with TS2344 x10 as expected)

$ pnpm typecheck
... all packages Done ... typecheck_exit=0

$ pnpm test
 Test Files  6 passed (6)
      Tests  15 passed (15)
test_exit=0
```

## Known issues / not verified

- `openapi.yaml` YAML is structurally linted only — **no YAML parser exists on this host** (pyyaml/yq/ruby/actionlint absent; disk full prevents installs). JSON schemas/fixtures are fully parsed.
- `pnpm install` not run for the new `@excursions/contracts` package (disk 100%); validator runs via plain `node`. Run `pnpm install` after freeing disk.
- Docker stack (`make up`/`make demo`), GPS timing, legacy flow, and CI lint **not verified** — Docker daemon inaccessible from this shell (CR-006). No Debezium claim is made; the existing outbox is a transactional outbox, not CDC.
- Java is JDK 27, Maven missing — Stage 1 legacy office build path needs an owner decision (CR-006).

## Next step

STOP for owner approval of CR-001…CR-008. On approval: reconcile to one
canonical contract set, run `pnpm install`, re-validate, tag `contracts-v1`,
then proceed to Stage 1 in order.
