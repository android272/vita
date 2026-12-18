#!/bin/sh
# Build is the caller's job (docker-compose.prod.build.yml). This script
# recreates the vita-prod project with empty volumes, then checks that
# bundled PostgreSQL and Redis refuse blank passwords, migrations apply,
# health and the module registry answer, uploads and Postgres data survive
# a restart, and a pg_dump restores a deleted row.
# It deletes the vita-prod volumes. Do not point it at a household you want
# to keep.
set -eu

root=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
cd "$root"

env_file=${1:-}
own_env=0
if [ -z "$env_file" ]; then
  env_file=$(mktemp)
  own_env=1
  sh "$root/scripts/prod-test-env.sh" "$env_file"
fi

dump=
restore_log=
empty_env=

fail() {
  echo "$1" >&2
  exit 1
}

compose_with() {
  file=$1
  shift
  env \
    -u COMPOSE_PROFILES \
    -u VITA_VERSION \
    -u API_PORT \
    -u WEB_PORT \
    -u POSTGRES_USER \
    -u POSTGRES_PASSWORD \
    -u POSTGRES_DB \
    -u DATABASE_URL \
    -u REDIS_PASSWORD \
    -u REDIS_URL \
    -u SESSION_SECRET \
    -u NEXT_PUBLIC_API_URL \
    -u WEB_ORIGIN \
    -u UPLOADS_DIR \
    docker compose --env-file "$file" \
    -f docker-compose.prod.yml \
    -f docker-compose.prod.build.yml \
    "$@"
}

compose() {
  compose_with "$env_file" "$@"
}

cleanup() {
  docker rm -f vita-web-urltest >/dev/null 2>&1 || true
  if [ -n "$dump" ]; then
    rm -f "$dump"
  fi
  if [ -n "$restore_log" ]; then
    rm -f "$restore_log"
  fi
  if [ -n "$empty_env" ]; then
    rm -f "$empty_env"
  fi
  if [ "$own_env" -eq 1 ]; then
    rm -f "$env_file"
  fi
}

trap cleanup EXIT

# shellcheck disable=SC1090
set -a
. "$env_file"
set +a

applied_migrations() {
  raw=$(
    compose exec -T postgres \
      psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc \
      "SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name;"
  )
  printf '%s' "$raw" | tr -d '\r'
}

sql_value() {
  raw=$(
    compose exec -T postgres \
      psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "$1"
  )
  printf '%s' "$raw" | tr -d '[:space:]'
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

wait_log() {
  file=$1
  service=$2
  pattern=$3
  i=0
  while [ "$i" -lt 40 ]; do
    if compose_with "$file" logs "$service" 2>&1 | grep -q "$pattern"; then
      return 0
    fi
    i=$((i + 1))
    sleep 1
  done
  compose_with "$file" logs "$service" >&2 || true
  fail "Timed out waiting for ${service} to log: ${pattern}"
}

cleanup_url_probe() {
  docker rm -f vita-web-urltest >/dev/null 2>&1 || true
}

echo "Checking image configuration..."
assert_no_baked_secrets vita-api:local
assert_no_baked_secrets vita-web:local

empty_env=$(mktemp)
cat >"$empty_env" <<'EOF'
COMPOSE_PROFILES=bundled
API_PORT=3001
WEB_PORT=3000
POSTGRES_USER=vita
POSTGRES_PASSWORD=
POSTGRES_DB=vita
DATABASE_URL=postgresql://vita:unused@postgres:5432/vita
REDIS_PASSWORD=
REDIS_URL=redis://:unused@redis:6379
SESSION_SECRET=ci-only-session-secret
NEXT_PUBLIC_API_URL=http://localhost:3001
WEB_ORIGIN=http://localhost:3000
EOF

echo "Checking that blank bundled passwords refuse to start..."
compose_with "$empty_env" --profile bundled down -v >/dev/null 2>&1 || true
compose_with "$empty_env" up -d postgres redis
wait_log "$empty_env" postgres "superuser password is not specified"
wait_log "$empty_env" redis "REDIS_PASSWORD is not set"
compose_with "$empty_env" --profile bundled down -v
rm -f "$empty_env"

echo "Recreating the production stack with empty database volumes..."
compose --profile bundled down -v
compose up -d --wait

api_uid=$(compose exec -T api id -u | tr -d '[:space:]')
web_uid=$(compose exec -T web id -u | tr -d '[:space:]')
if [ "$api_uid" = "0" ] || [ "$web_uid" = "0" ]; then
  fail "Production containers must not run as root (api=${api_uid} web=${web_uid})."
fi

migrations=$(applied_migrations)
expected='20261211054311_init
20261211223000_add_instance_module
20261218160000_add_user_household_and_instance_settings'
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

echo "Checking that uploads and Postgres survive a restart..."
compose exec -T api sh -c 'printf %s backup-marker > /app/uploads/marker.txt'
compose exec -T postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -c \
  "INSERT INTO \"UserDataRecord\" (\"updatedAt\", label) VALUES (CURRENT_TIMESTAMP, 'backup-marker');"
if [ "$(sql_value "SELECT count(*) FROM \"UserDataRecord\" WHERE label = 'backup-marker';")" != "1" ]; then
  fail "Backup marker was not inserted."
fi

compose stop
compose up -d --wait
upload=$(compose exec -T api cat /app/uploads/marker.txt | tr -d '\r')
if [ "$upload" != "backup-marker" ]; then
  fail "Uploads volume did not keep the marker across a restart."
fi
if [ "$(sql_value "SELECT count(*) FROM \"UserDataRecord\" WHERE label = 'backup-marker';")" != "1" ]; then
  fail "Postgres volume did not keep the marker across a restart."
fi

echo "Checking pg_dump restore..."
dump=$(mktemp)
restore_log=$(mktemp)
compose exec -T postgres \
  pg_dump --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --clean --if-exists --no-owner --no-privileges \
  >"$dump"
compose exec -T postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -c \
  "DELETE FROM \"UserDataRecord\" WHERE label = 'backup-marker';"
if [ "$(sql_value "SELECT count(*) FROM \"UserDataRecord\" WHERE label = 'backup-marker';")" != "0" ]; then
  fail "Backup marker was still present after delete."
fi
compose stop api web
if ! compose exec -T postgres \
  psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set ON_ERROR_STOP=1 \
  <"$dump" >"$restore_log" 2>&1; then
  cat "$restore_log" >&2
  fail "pg_dump restore failed."
fi
if [ "$(sql_value "SELECT count(*) FROM \"UserDataRecord\" WHERE label = 'backup-marker';")" != "1" ]; then
  fail "pg_dump restore did not bring the marker back."
fi
compose up -d --wait
health=$(curl -fsS "http://127.0.0.1:${api_port}/health")
printf '%s\n' "$health" | grep -q '"status":"ok"' || fail "API health failed after restore."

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
