#!/usr/bin/env bash
set -euo pipefail
unset VAPID_PUBLIC_KEY VAPID_PRIVATE_KEY VAPID_SUBJECT PUSH_SUBSCRIPTIONS QR_PREVIOUS_PUBLIC_KEYS
cd "$(dirname "$0")"
export DB_PASSWORD="$(openssl rand -hex 24)" JWT_SECRET="$(openssl rand -hex 32)" QR_HMAC_SECRET="$(openssl rand -hex 32)" DEMO_PASSWORD="$(openssl rand -hex 16)"
export QR_ED25519_PRIVATE_KEY_PEM="$(openssl genpkey -algorithm ED25519 | awk '{printf "%s\\n",$0}')"
export DEMO_MODE=true DEMO_RESET_ENABLED=true WEATHER_MODE=fixtures_only AUTO_CANCEL=true BFF_PORT=0 RATE_LIMIT=500
export GEMINI_API_KEY='' GEMINI_MODEL=''
export COMPOSE_PROJECT_NAME="kerala-check-$(openssl rand -hex 4)"
if [[ "${VERIFY_WEB:-false}" == true ]]; then
  export COMPOSE_FILE=compose.yaml:compose.web.yaml
  read -r BFF_PORT SHELL_PORT SEARCH_PORT PICKUP_PORT GUIDE_PORT < <(node -e '
    const net=require("node:net");
    const servers=Array.from({length:5},()=>net.createServer());
    Promise.all(servers.map(s=>new Promise(r=>s.listen(0,"127.0.0.1",()=>r(s.address().port))))).then(ports=>{
      console.log(ports.join(" "));servers.forEach(s=>s.close());
    })')
  export BFF_PORT SHELL_PORT SEARCH_PORT PICKUP_PORT GUIDE_PORT
  export WEB_ORIGIN="http://localhost:$SHELL_PORT" CORS_ORIGINS="http://localhost:$SHELL_PORT"
fi
trap 'docker compose down -v --remove-orphans >/dev/null 2>&1' EXIT
docker compose up -d --build --wait --wait-timeout 140
export API_BASE="http://$(docker compose port gateway 3000)/api/v1"
node --test verify.mjs
if [[ "${VERIFY_BROWSER:-false}" == true ]]; then node --test browser.mjs; fi
if [[ "${VERIFY_WEB:-false}" == true ]]; then node --test shell.mjs; fi
node --test legacy.mjs
