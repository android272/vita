#!/bin/sh
# Build is the caller's job. This script recreates the production Compose
# project with empty database volumes, then checks migrations, health, the
# module registry, non-root users, and a runtime API URL.
# It deletes the vita-prod volumes. Do not point it at a household you want
# to keep.
set -eu

root=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
cd "$root"

compose() {
  docker compose -f docker-compose.prod.yml "$@"
}

fail() {
  echo "$1" >&2
  exit 1
}

applied_migrations() {
  raw=$(
    compose exec -T postgres \
      psql -U "${POSTGRES_USER:-vita}" -d "${POSTGRES_DB:-vita}" -tAc \
      "SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name;"
  )
  printf '%s' "$raw" | tr -d '\r'
}

image_env() {
  docker image inspect "$1" --format '{{range .Config.Env}}{{println .}}{{end}}'
}

assert_no_baked_secrets() {
  image=$1
  env=$(image_env "$image")
  if printf '%s\n' "$env" | grep -E '^(DATABASE_URL|REDIS_URL|POSTGRES_PASSWORD|POSTGRES_USER|NEXT_PUBLIC_API_URL|WEB_ORIGIN)='; then
    fail "${image} bakes runtime configuration into the image environment."
  fi
  user=$(docker image inspect "$image" --format '{{.Config.User}}')
  if [ "$user" != "node" ]; then
    fail "${image} runs as \"${user}\". Expected the node user."
  fi
  if ! docker run --rm --entrypoint node "$image" -e 'const fs=require("node:fs"); const path=require("node:path"); const hits=[]; const walk=(dir)=>{ for (const entry of fs.readdirSync(dir,{withFileTypes:true})) { if (entry.name==="node_modules"||entry.name===".pnpm") continue; const full=path.join(dir,entry.name); if (entry.isDirectory()) walk(full); else if (entry.name===".env"||entry.name.startsWith(".env.")) hits.push(full); } }; walk("/app"); if (hits.length>0) { console.error(hits.join("\n")); process.exit(1); }'; then
    fail "${image} contains an env file."
  fi
}

wait_http() {
  url=$1
  i=0
  while [ "$i" -lt 40 ]; do
    if curl -fsS "$url" >/dev/null 2>&1; then
      return 0
    fi
    i=$((i + 1))
    sleep 1
  done
  fail "Timed out waiting for ${url}"
}

cleanup_url_probe() {
  docker rm -f vita-web-urltest >/dev/null 2>&1 || true
}

trap cleanup_url_probe EXIT

echo "Checking image configuration..."
assert_no_baked_secrets vita-api:local
assert_no_baked_secrets vita-web:local

echo "Recreating the production stack with empty database volumes..."
compose down -v
compose up -d --wait

api_uid=$(compose exec -T api id -u | tr -d '[:space:]')
web_uid=$(compose exec -T web id -u | tr -d '[:space:]')
if [ "$api_uid" = "0" ] || [ "$web_uid" = "0" ]; then
  fail "Production containers must not run as root (api=${api_uid} web=${web_uid})."
fi

migrations=$(applied_migrations)
expected='20261211054311_init
20261211223000_add_instance_module'
if [ "$migrations" != "$expected" ]; then
  printf 'Applied migrations:\n%s\n' "$migrations" >&2
  fail "Expected the committed migrations on a fresh database."
fi

api_port=${API_PORT:-3001}
web_port=${WEB_PORT:-3000}
health=$(curl -fsS "http://127.0.0.1:${api_port}/health")
printf '%s\n' "$health" | grep -q '"status":"ok"'
printf '%s\n' "$health" | grep -q '"database":"ok"'
printf '%s\n' "$health" | grep -q '"redis":"ok"'

modules=$(curl -fsS "http://127.0.0.1:${api_port}/modules")
for id in recipes pantry meal-planning shopping food-log; do
  printf '%s\n' "$modules" | grep -q "\"id\":\"${id}\"" || fail "Module registry did not list ${id}."
done

page=$(curl -fsS "http://127.0.0.1:${web_port}/")
printf '%s\n' "$page" | grep -q 'Vita' || fail "Web home page did not render."
printf '%s\n' "$page" | grep -q 'localhost:3001' || fail "Web home page did not receive the runtime API URL."

echo "Checking that a second start does not reapply migrations..."
compose restart api
compose up -d --wait
migrations_again=$(applied_migrations)
if [ "$migrations_again" != "$expected" ]; then
  printf 'Migrations after restart:\n%s\n' "$migrations_again" >&2
  fail "Restarting the API changed the applied migrations."
fi

logs=$(compose logs api)
printf '%s\n' "$logs" | grep -q 'Applying database migrations' || fail "API logs do not show prisma migrate deploy."
if printf '%s\n' "$logs" | grep -q 'Database migration failed'; then
  fail "API logs report a failed migration."
fi

echo "Checking that NEXT_PUBLIC_API_URL is read at request time..."
cleanup_url_probe
docker run -d --name vita-web-urltest --platform linux/amd64 \
  -e NEXT_PUBLIC_API_URL=http://files.example:3999 \
  -e PORT=3000 \
  -p 127.0.0.1:3010:3000 \
  vita-web:local >/dev/null
wait_http http://127.0.0.1:3010/
probe=$(curl -fsS http://127.0.0.1:3010/)
printf '%s\n' "$probe" | grep -q 'files.example:3999' || fail "Web container ignored the runtime API URL."
if printf '%s\n' "$probe" | grep -q 'localhost:3001'; then
  fail "Web container still served a baked localhost API URL."
fi
cleanup_url_probe

echo "Production stack is healthy, migrated, and runtime-configured."
