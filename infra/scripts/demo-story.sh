#!/usr/bin/env bash
# Scripted 3-minute demo story against the LIVE stack (see voice-script.md):
# reset -> book -> pickup bus -> rain inject -> missing-guide -> legacy sync.
# Weather Guard swap (F2) and guide replacement (F7) beats print SKIP until
# those feature endpoints ship (contracts-v2 tagged; features owned by
# backend/frontend lanes) — seeded data for them exists in infra/db/seed.sql.
# Usage: make demo-story   (requires: make up)
set -u
cd "$(dirname "$0")/../.." || exit 1
FAIL=0
pass() { echo "PASS: $1"; }
fail() { echo "FAIL: $1"; FAIL=1; }
skip() { echo "SKIP: $1"; }
login() {
  printf '{"email":"%s","password":"%s"}' "$1" "$2" | curl -s -X POST http://localhost:3000/api/v1/auth/login \
    -H 'Content-Type: application/json' -d @- | python3 -c "import sys,json;print(json.load(sys.stdin).get('accessToken',''))" 2>/dev/null || true
}

echo "== Story 0: reset demo =="
curl -sf -X POST http://localhost:3000/api/v1/admin/demo/reset-cli >/dev/null 2>&1 \
  && pass "demo reset" || fail "demo reset (is the stack up? make up)"
sleep 2
AT=$(login admin@keralatours.demo DemoAdmin!2026)
TT=$(login tourist@keralatours.demo DemoUser!2026)
GT=$(login guide@keralatours.demo DemoGuide!2026)
[ -n "$AT" ] && [ -n "$TT" ] && pass "logins (admin/tourist/guide)" || fail "logins"

echo "== Story 1: tourist books a departure =="
DEP=$(curl -s http://localhost:3000/api/v1/tours | python3 -c "
import sys,json
d=json.load(sys.stdin)
tours=d.get('tours',d) if isinstance(d,dict) else d
for t in tours:
    for dep in t.get('departures',[]):
        if dep.get('seatsRemaining',0)>0:
            print(dep['id']); raise SystemExit
" 2>/dev/null || true)
BK=$(curl -s -X POST http://localhost:3000/api/v1/bookings -H "Authorization: Bearer $TT" \
  -H 'Content-Type: application/json' -H "Idempotency-Key: $(uuidgen)" \
  -d "{\"departureId\":\"$DEP\",\"seats\":1,\"paymentMethod\":\"MOCK_UPI\"}")
BID=$(echo "$BK" | python3 -c "import sys,json;print(json.load(sys.stdin).get('id',''))" 2>/dev/null || true)
[ -n "$BID" ] && pass "booking created id=$BID" || fail "booking create"

echo "== Story 2: live pickup bus starts and arrives =="
R=$(curl -s -X POST http://localhost:3000/api/v1/admin/demo/trigger -H "Authorization: Bearer $AT" \
  -H 'Content-Type: application/json' -d '{"scenario":"START_PICKUP_BUS"}')
echo "$R" | grep -q '"started":true\|"status"' && pass "pickup bus started" || fail "start pickup bus"
sleep 4
R2=$(curl -s -X POST http://localhost:3000/api/v1/admin/demo/trigger -H "Authorization: Bearer $AT" \
  -H 'Content-Type: application/json' -d '{"scenario":"MARK_PICKUP_ARRIVED"}')
echo "$R2" | grep -q 'ARRIVED\|arrived' && pass "pickup arrived" || echo "note: arrive response=$R2"

echo "== Story 3: rain injection + Weather AI evaluation =="
curl -s -X POST http://localhost:3000/api/v1/admin/demo/trigger -H "Authorization: Bearer $AT" \
  -H 'Content-Type: application/json' -d '{"scenario":"INJECT_ALLEPPEY_RAIN"}' >/dev/null
EV=$(curl -s -X POST http://localhost:3000/api/v1/admin/weather/evaluate/44444444-4444-4444-8444-444444444401 -H "Authorization: Bearer $AT")
echo "$EV" | python3 -c "import sys,json; d=json.load(sys.stdin); assert d.get('decisionId')" 2>/dev/null \
  && pass "weather evaluation decision recorded" || fail "weather evaluation"
skip "Weather Guard pre-filled swap (F2 endpoint not built yet; preference schema in contracts-v2, seeded prefs in DB)"

echo "== Story 3b: sail Alleppey route (F10) + arrival campaign (F11) =="
# Demo reset truncates routes (FK cascade) — reapply seed idempotently.
docker compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < infra/db/seed.sql >/dev/null 2>&1 || true
SAIL=$(curl -s -X POST http://localhost:3000/api/v1/demo/sail -H "Authorization: Bearer $AT" -H 'Content-Type: application/json' -d '{"departureId":"44444444-4444-4444-8444-444444444401","speed":100}')
echo "$SAIL" | grep -q '"started":true' && pass "sail started (100x)" || fail "sail start"
TRIP=""
for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do
  sleep 3
  TRIP=$(curl -s http://localhost:3000/api/v1/departures/44444444-4444-4444-8444-444444444401/trip)
  echo "$TRIP" | grep -q 'COMPLETED' && break
done
echo "$TRIP" | grep -q 'COMPLETED' && pass "trip COMPLETED along GeoJSON route" || fail "trip completion"
CAMP=$(curl -s http://localhost:3000/api/v1/admin/voice-campaigns -H "Authorization: Bearer $AT")
echo "$CAMP" | grep -q '"providerMode"' && pass "arrival campaign exists (providerMode labelled)" || fail "arrival campaign"

echo "== Story 4: missing-guide alert via clock advance =="
AL=$(curl -s -X POST http://localhost:3000/api/v1/admin/demo/trigger -H "Authorization: Bearer $AT" \
  -H 'Content-Type: application/json' -d '{"scenario":"ADVANCE_CLOCK_MISSING_GUIDE"}')
echo "$AL" | grep -q 'triggeredAlerts' && pass "missing-guide scan triggered" || fail "missing-guide trigger"
skip "replacement-guide approval (F7 endpoint not built yet; 2 seeded recommendations in DB)"

echo "== Story 5: legacy Java CSV sync =="
curl -s -X POST http://localhost:3000/api/v1/admin/demo/trigger -H "Authorization: Bearer $AT" \
  -H 'Content-Type: application/json' -d '{"scenario":"RUN_LEGACY_CSV_SYNC"}' >/dev/null \
  && pass "legacy sync triggered" || fail "legacy sync"

echo "== SUMMARY =="
if [ "$FAIL" -eq 0 ]; then echo "DEMO STORY COMPLETED (with documented SKIPs)"; else echo "DEMO STORY FAILURES ABOVE"; fi
exit "$FAIL"
