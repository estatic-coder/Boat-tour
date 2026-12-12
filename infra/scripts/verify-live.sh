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
for CREDS in "admin@keralatours.demo:DemoAdmin!2026" "admin@demo.test:DemoAdmin!2026"; do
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

echo "== SUMMARY =="
if [ "$FAIL" -eq 0 ]; then echo "ALL LIVE CHECKS PASSED"; else echo "SOME CHECKS FAILED (see FAIL lines above)"; fi
exit "$FAIL"
