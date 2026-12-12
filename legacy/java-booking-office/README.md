# Java Booking Office (`/legacy/java-booking-office`)

Plain Java 17 (no dependencies) mock on-prem booking office per the prompt
drop-folder contract. The demo-running HTTP variant is
`services/legacy-java-office`; this folder is the prompt-layout deliverable
(CR-005). CSV columns: `external_ref,departure_id,tour_code,guest_email,guest_name,seats,amount_inr,language`
(legacy-sync consumes its subset; `tour_code` is validated locally here).

## Run (host JDK, no Maven needed)
```bash
mkdir -p /tmp/opencode/legacy-out
javac --release 17 -d /tmp/opencode/legacy-out legacy/java-booking-office/src/LegacyBookingOffice.java
LEGACY_INBOUND_DIR=/tmp/opencode/drop/inbound java -cp /tmp/opencode/legacy-out LegacyBookingOffice export --demo
LEGACY_OUTBOUND_DIR=legacy/java-booking-office/samples java -cp /tmp/opencode/legacy-out LegacyBookingOffice import malformed_rows.csv
```

## Samples
| File | Contents | Expected handling |
|---|---|---|
| `valid_bookings.csv` | 3 valid rows | imported once |
| `duplicate_rows.csv` | same `external_ref` twice | second row idempotent-upserted by legacy-sync (no double seat decrement) |
| `malformed_rows.csv` | bad email, unknown tour code, negative seats, non-UUID departure | rows dead-lettered (`legacy_dead_letters` + errors CSV) |
| `resent_valid_bookings.csv` | byte-identical copy of `valid_bookings.csv` | skipped by SHA-256 checksum registry |

Docker: `docker build -t legacy-office legacy/java-booking-office` (Maven in-image; not built on this host — daemon denied, see walkthrough).
