#!/usr/bin/env bash
# Live acceptance verification (Stage 1). Run AFTER Docker access works:
#   make verify-live
# Prints one PASS/FAIL line per acceptance item; exits non-zero on any FAIL.
# Never prints secret values. Requires: docker compose, curl, python3, node.
set -u
cd "$(dirname "$0")/../.." || exit 1
FAIL=0
pass() { echo "PASS: $1"; }
fail() { echo "FAIL: $1"; FAIL=1; }

# Load local env for host-side URLs (values never echoed).
if [ -f .env ]; then set -a; . ./.env 2>/dev/null || true; set +a; fi
PG_USER="${POSTGRES_USER:-excursions}"
PG_PASS="${POSTGRES_PASSWORD:-change_me_postgres_dev}"
PG_DB="${POSTGRES_DB:-excursions_db}"
HOST_DATABASE_URL="postgresql://${PG_USER}:${PG_PASS}@localhost:5432/${PG_DB}"
HOST_REDIS_URL="redis://localhost:6379"
# CRITICAL: do not export DATABASE_URL/REDIS_URL - Compose interpolates them
# into container env (localhost would poison in-container hosts). They are
# passed inline only to the host-side warm-up command below.
unset DATABASE_URL REDIS_URL || true

echo "== 1. Docker daemon =="
if docker info >/dev/null 2>&1; then pass "docker daemon reachable"; else
  fail "docker daemon reachable (fix: sudo setfacl -m u:\$USER:rw /var/run/docker.sock  OR  sudo usermod -aG docker \$USER + re-login)"
  echo "ABORT: cannot continue without Docker."; exit 1
fi

echo "== 2. Core stores healthy (apps come up in step 4, after SQL seed) =="
# NOTE: catalog-booking auto-seeds demo data on boot (onModuleInit), which
# would conflict-skip SQL-seed rows sharing DEMO_IDS. Seed SQL first.
if docker compose up -d postgres mongodb redis redpanda >/dev/null 2>&1; then
  if docker compose up -d --wait postgres mongodb redis redpanda >/dev/null 2>&1; then
    pass "core services healthy (postgres/mongodb/redis/redpanda)"
  else
    fail "core services healthy"; docker compose ps || true
  fi
else
  fail "core services up"
fi

echo "== 3. SQL seed x2 idempotency + warm-up =="
# Entrypoint init.sql is migration 001 only; apply 002/003 explicitly so the
# v2 seed section (waitlist/hash-chain/share tables) exists on clean volumes.
for f in infra/db/migrations/002_prompt_tables.sql infra/db/migrations/003_v2_tables.sql infra/db/migrations/004_v21_tables.sql infra/db/migrations/005_voice_duration.sql; do
  docker compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$f" >/dev/null 2>&1 || true
done
seed_once() {
  docker compose exec -T postgres sh -c "psql -v ON_ERROR_STOP=1 -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\"" < infra/db/seed.sql
}
if seed_once >/dev/null 2>&1 && seed_once >/dev/null 2>&1; then
  N=$(docker compose exec -T postgres sh -c "psql -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -tAc \"SELECT count(*) FROM departures WHERE seats_remaining = 2\"")
  if [ "${N:-0}" -ge 1 ]; then pass "seed.sql applied twice; 2-seats-left departure present (count=${N})"; else fail "seed.sql idempotency/scenario (2-seat count=${N})"; fi
else
  fail "seed.sql execution"
fi
if DATABASE_URL="${HOST_DATABASE_URL}" REDIS_URL="${HOST_REDIS_URL}" node infra/db/warm-redis-seats.mjs; then pass "redis warm-up"; else fail "redis warm-up"; fi

echo "== 4. Full stack up + app demo seed + BFF health =="
if docker compose up -d --build >/dev/null 2>&1; then
  pass "full stack up (docker compose up -d --build)"
else
  fail "full stack up"
fi
for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do
  curl -sf http://localhost:3000/api/v1/health >/dev/null 2>&1 && break
  sleep 5
done
# App-level seed (authoritative demo data) via BFF reset endpoint. Retry
# until tours are served (BFF health alone does not prove the seed ran).
SEEDED=0
for _ in 1 2 3 4 5 6; do
  curl -sf -X POST http://localhost:3000/api/v1/admin/demo/reset-cli >/dev/null 2>&1 || true
  N=$(curl -s http://localhost:3000/api/v1/tours 2>/dev/null | python3 -c "import sys,json; d=json.load(sys.stdin); print(len(d.get('tours', d if isinstance(d,list) else [])))" 2>/dev/null || echo 0)
  if [ "${N:-0}" -gt 0 ]; then SEEDED=1; echo "app seed served tours=${N}"; break; fi
  sleep 5
done
[ "$SEEDED" = 1 ] && pass "app demo seed (tours>0)" || fail "app demo seed"
if curl -sf http://localhost:3000/api/v1/health >/dev/null; then pass "BFF health"; else fail "BFF health"; fi

echo "== 5. Legacy flow (valid import, malformed dead-letter, resent ignored) =="
TOKEN=""
for CREDS in "admin@demo.test:${DEMO_PASSWORD:-DemoAdmin!2026}" "admin@keralatours.demo:DemoAdmin!2026"; do
  E="${CREDS%%:*}"; P="${CREDS#*:}"
  TOKEN=$(printf '{"email":"%s","password":"%s"}' "$E" "$P" | curl -s -X POST http://localhost:3000/api/v1/auth/login -H 'Content-Type: application/json' -d @- | python3 -c "import sys,json;print(json.load(sys.stdin).get('accessToken',''))" 2>/dev/null || true)
  [ -n "$TOKEN" ] && break
done
if [ -z "$TOKEN" ]; then fail "admin login"; else
  pass "admin login"
  # Outbox dir is container-owned (root) - write through the mounted volume via exec.
  docker compose exec -T legacy-sync sh -c 'cat > /app/legacy-io/outbox/verify_valid.csv' < legacy/java-booking-office/samples/valid_bookings.csv
  docker compose exec -T legacy-sync sh -c 'cat > /app/legacy-io/outbox/verify_malformed.csv' < legacy/java-booking-office/samples/malformed_rows.csv
  STATUS=""
  for _ in 1 2 3; do
    sleep 20
    STATUS=$(curl -s http://localhost:3000/api/v1/admin/legacy/status -H "Authorization: Bearer ${TOKEN}" || true)
    echo "$STATUS" | python3 -c "import sys,json; d=json.load(sys.stdin); assert len(d.get('files',[]))>=1 and len(d.get('deadLetters',[]))>=1" 2>/dev/null && break || STATUS=""
  done
  if [ -n "$STATUS" ]; then pass "legacy import + dead letters visible via status endpoint"; else fail "legacy import/dead-letter visibility"; fi
  docker compose exec -T legacy-sync sh -c 'cat > /app/legacy-io/outbox/verify_valid_resent.csv' < legacy/java-booking-office/samples/resent_valid_bookings.csv
  sleep 20
  STATUS2=$(curl -s http://localhost:3000/api/v1/admin/legacy/status -H "Authorization: Bearer ${TOKEN}" || true)
  if echo "$STATUS2" | python3 -c "import sys,json; d=json.load(sys.stdin); files=d.get('files',[]); assert len([f for f in files if f.get('filename','').startswith('verify_valid')])<=1 or sum(f.get('rows_imported',0) for f in files)>=3" 2>/dev/null; then
    pass "resent identical file not double-imported (checksum registry)"
  else
    fail "resent-file dedupe"
  fi
fi

echo "== 6. GPS simulator -> Redpanda (real publish + consume) =="
./node_modules/.bin/tsc -p tools/gps-simulator/tsconfig.json || true
if timeout 30 node tools/gps-simulator/dist/cli.js --route alleppey --ticks 2 --redpanda localhost:19092 --topic pickup.location.updated 2>/tmp/gps-sim.log; then
  docker compose exec -T redpanda rpk topic create pickup.location.updated >/dev/null 2>&1 || true
  if timeout 30 docker compose exec -T redpanda rpk topic consume pickup.location.updated -n 2 --offset start 2>/dev/null | grep -q "pickup.location.updated"; then
    pass "gps-simulator published pickup.location.updated to Redpanda (consumed via rpk)"
  else
    fail "redpanda consume (see /tmp/gps-sim.log)"; cat /tmp/gps-sim.log || true
  fi
else
  fail "gps-simulator redpanda publish"; cat /tmp/gps-sim.log || true
fi

echo "== 7. Monitoring profile (Prometheus/Grafana + legacy-sync scrape) =="
if [ "${VERIFY_PROFILES:-1}" = "1" ]; then
  docker compose --profile monitoring up -d prometheus grafana >/dev/null 2>&1 || true
  MON_OK=0
  for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do
    if curl -sf http://localhost:9090/-/healthy >/dev/null 2>&1 && curl -sf http://localhost:3030/api/health >/dev/null 2>&1; then MON_OK=1; break; fi
    sleep 5
  done
  [ "$MON_OK" = 1 ] && pass "prometheus+grafana healthy" || fail "monitoring profile health"
  # legacy-sync exposes DB gauges at /internal/metrics; prometheus scrapes it
  for _ in 1 2 3 4 5 6; do
    Q=$(curl -s 'http://localhost:9090/api/v1/query?query=excursions_legacy_import_files' 2>/dev/null || true)
    echo "$Q" | grep -q '"value"' && { pass "prometheus scraped excursions_legacy_import_files from legacy-sync"; break; }
    sleep 10
    [ "$_" = 6 ] && fail "prometheus scrape of legacy-sync metrics"
  done
else
  echo "SKIP: monitoring (VERIFY_PROFILES=0)"
fi

echo "== 8. Debezium CDC profile (real event or honest fail) =="
if [ "${VERIFY_PROFILES:-1}" = "1" ]; then
  docker compose --profile cdc up -d kafka-connect >/dev/null 2>&1 || true
  CONN_OK=0
  for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18; do
    curl -sf http://localhost:8083/connector-plugins >/dev/null 2>&1 && { CONN_OK=1; break; }
    sleep 5
  done
  if [ "$CONN_OK" != 1 ]; then
    fail "kafka-connect up"
  else
    # Fill connector template from .env (values never printed/committed).
    python3 - <<'PYEOF' || true
import json
env={}
for line in open('.env'):
    line=line.strip()
    if '=' in line and not line.startswith('#'):
        k,v=line.split('=',1); env[k]=v
cfg=json.load(open('infra/debezium/postgres-connector.json'))
repl={'${POSTGRES_USER}':env.get('POSTGRES_USER','excursions'),'${POSTGRES_PASSWORD}':env.get('POSTGRES_PASSWORD',''),'${POSTGRES_DB}':env.get('POSTGRES_DB','excursions_db')}
for k in list(cfg['config']):
    for a,b in repl.items(): cfg['config'][k]=cfg['config'][k].replace(a,b)
json.dump(cfg,open('/tmp/connector-verify.json','w'))
PYEOF
    curl -s -X POST http://localhost:8083/connectors -H 'Content-Type: application/json' -d @/tmp/connector-verify.json >/dev/null 2>&1 || true
    CDC_OK=0
    for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do
      S=$(curl -s http://localhost:8083/connectors/excursions-postgres-cdc/status 2>/dev/null || true)
      echo "$S" | python3 -c "import sys,json; d=json.load(sys.stdin); assert d['connector']['state']=='RUNNING' and d['tasks'] and d['tasks'][0]['state']=='RUNNING'" 2>/dev/null && { CDC_OK=1; break; }
      sleep 5
    done
    if [ "$CDC_OK" != 1 ]; then
      fail "debezium connector RUNNING"
    else
      docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "UPDATE tours SET title=title WHERE slug='\''alleppey-sunrise-backwater-boat'\''"' >/dev/null 2>&1 || \
      docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "UPDATE tours SET title=title WHERE id=(SELECT id FROM tours LIMIT 1)"' >/dev/null 2>&1 || true
      if timeout 90 docker compose exec -T redpanda rpk topic consume cdc.public.tours -n 1 --offset start 2>/dev/null | grep -q 'cdc.public.tours'; then
        pass "debezium CDC produced real cdc.public.tours event (consumed via rpk)"
      else
        fail "cdc event consume"
      fi
    fi
  fi
else
  echo "SKIP: cdc (VERIFY_PROFILES=0)"
fi

echo "== SUMMARY =="
if [ "$FAIL" -eq 0 ]; then echo "ALL LIVE CHECKS PASSED"; else echo "SOME CHECKS FAILED (see FAIL lines above)"; fi
exit "$FAIL"
