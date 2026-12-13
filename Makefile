.PHONY: up down logs seed demo migrate test lint typecheck clean reset-demo build profiles-check verify-live demo-story

up:
	docker compose up -d --build

down:
	docker compose down

logs:
	docker compose logs -f --tail=100

demo:
	docker compose exec -T bff node -e "fetch('http://localhost:3000/api/v1/admin/demo/reset-cli', {method:'POST'}).then(r=>{if(!r.ok)process.exit(1);return r.text()}).then(console.log)" || \
	curl -sf -X POST http://localhost:3000/api/v1/admin/demo/reset-cli

test:
	pnpm test

typecheck:
	pnpm typecheck

lint:
	pnpm lint

build:
	pnpm build

# NOTE: warm-up runs on the host and needs Postgres/Redis reachable on
# localhost (script defaults). Export DATABASE_URL/REDIS_URL for other hosts;
# compose-internal hostnames (postgres/redis) do not resolve from the host.
seed:
	docker compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$$POSTGRES_USER" -d "$$POSTGRES_DB"' < infra/db/seed.sql
	node infra/db/warm-redis-seats.mjs

migrate:
	for f in infra/db/migrations/*.sql; do echo "== $$f"; docker compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$$POSTGRES_USER" -d "$$POSTGRES_DB"' < "$$f"; done

clean:
	docker compose down -v

reset-demo:
	docker compose down -v
	docker compose up -d --build
	$(MAKE) demo

profiles-check:
	docker compose config >/dev/null && echo "compose default OK"
	docker compose --profile cdc --profile monitoring config >/dev/null && echo "compose cdc+monitoring OK"

verify-live:
	bash infra/scripts/verify-live.sh

demo-story:
	bash infra/scripts/demo-story.sh
