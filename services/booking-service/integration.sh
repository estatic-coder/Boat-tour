#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export TEST_DB_PASSWORD="$(openssl rand -hex 32)"
project="booking-test-$(openssl rand -hex 6)"
compose_booking_test() { docker compose -f compose.test.yaml -p "$project" "$@"; }
trap 'compose_booking_test --profile image down --volumes' EXIT
if [[ "${1:-}" == "--image" ]]; then
  export TEST_JWT_SECRET="$(openssl rand -hex 32)" TEST_QR_SECRET="$(openssl rand -hex 32)"
  compose_booking_test --profile image up --build -d --wait
else
  compose_booking_test up -d --wait
fi
export TEST_REDIS_URL="redis://$(compose_booking_test port cache 6379)"
export TEST_DB_PORT="$(compose_booking_test port db 5432 | cut -d: -f2)"
node dist/booking.test.js
node dist/integration.js
