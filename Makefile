.PHONY: up down logs demo reset-demo test typecheck lint build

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
