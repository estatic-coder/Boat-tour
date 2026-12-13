#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export TEST_DB_PASSWORD="$(openssl rand -hex 32)"
project="health-test-$(openssl rand -hex 6)"
compose_health_test() { docker compose -f ../booking-service/compose.test.yaml -p "$project" "$@"; }
trap 'compose_health_test down --volumes' EXIT
compose_health_test up -d --wait
export TEST_REDIS_URL="redis://$(compose_health_test port cache 6379)"
export TEST_DB_PORT="$(compose_health_test port db 5432 | cut -d: -f2)"
node dist/integration.js
