# Slice 5 Walkthrough — Legacy Java Office & CSV Sync (Workflow 5)

- **Objective**: Standalone Java booking office HTTP/CSV exporter (`LegacyOfficeServer.java`) + NestJS `legacy-sync` poller (SHA-256 checksum deduplication, row validation, idempotent upsert on `external_ref`, `legacy_dead_letters`, reconciled manifest CSV export), sample CSV, and Admin Legacy Import view.
- **Files Changed**: `services/legacy-java-office/src/LegacyOfficeServer.java`, `services/legacy-java-office/Dockerfile`, `services/legacy-sync/src/csv-parser.ts`, `legacy-sync.service.ts`, `legacy-sync.controller.ts`, `legacy-io/samples/sample_java_export.csv`, `services/legacy-sync/test/csv.test.ts`.
- **Commands Run**: `javac -d services/legacy-java-office/out services/legacy-java-office/src/LegacyOfficeServer.java`, live Java HTTP smoke test (`/health` + `POST /export-batch`), and `pnpm test`.
- **Actual Results**:
  - `LegacyOfficeServer` responded `{"status":"ok","service":"legacy-java-office"}` and generated `java_office_export_1797059268017.csv` (3 rows) on disk.
  - `services/legacy-sync/test/csv.test.ts` passed **2/2** tests (SHA-256 stability + dead-letter separation, duplicate checksum skip + `external_ref` idempotent upsert without double seat decrement).
- **Known Issues**: Full Postgres `legacy_sync` integration awaits Docker Compose runtime.
