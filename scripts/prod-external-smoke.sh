#!/bin/sh
# Start PostgreSQL 13 and Redis 6.2 outside the Compose project, then start
# only the API and the web app. COMPOSE_PROFILES is empty, so the bundled
# database containers stay off. Connection settings are the env file.
# Requires vita-api:local and vita-web:local from docker-compose.prod.build.yml.
# Deletes the vita-prod volumes. Do not point it at a household you want to keep.
set -eu

root=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
cd "$root"

env_file=$(mktemp)
pg_pass=ci-only-external-postgres
redis_pass=ci-only-external-redis

fail() {
  echo "$1" >&2
  exit 1
}

compose_with() {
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
    docker compose --env-file "$env_file" \
    -f docker-compose.prod.yml \
    -f docker-compose.prod.build.yml \
    "$@"
}

cleanup() {
  status=$?
  trap - EXIT
  compose_with --profile bundled down -v >/dev/null 2>&1 || true
  docker rm -f vita-external-postgres vita-external-redis >/dev/null 2>&1 || true
  rm -f "$env_file"
  exit "$status"
}

trap cleanup EXIT

cat >"$env_file" <<EOF
COMPOSE_PROFILES=
VITA_VERSION=latest
API_PORT=3001
WEB_PORT=3000
DATABASE_URL=postgresql://vita:${pg_pass}@host.docker.internal:55432/vita
REDIS_URL=redis://:${redis_pass}@host.docker.internal:56379
SESSION_SECRET=ci-only-external-session-secret
NEXT_PUBLIC_API_URL=http://external.example:3999
WEB_ORIGIN=http://external.example:3000
EOF

echo "Removing the bundled stack so only the external servers are used..."
compose_with --profile bundled down -v

echo "Starting external PostgreSQL 13 and Redis 6.2..."
docker run -d --name vita-external-postgres \
  -e POSTGRES_USER=vita \
  -e POSTGRES_PASSWORD="$pg_pass" \
  -e POSTGRES_DB=vita \
  -p 55432:5432 \
  postgres:13-alpine
docker run -d --name vita-external-redis \
  -p 56379:6379 \
  redis:6.2-alpine \
  redis-server --requirepass "$redis_pass" --maxmemory-policy noeviction

# pg_isready succeeds during initdb's temporary server, which then exits.
# Require several consecutive successes so the real server is the one up.
i=0
ready=0
while [ "$i" -lt 40 ]; do
  if docker exec vita-external-postgres pg_isready -U vita -d vita >/dev/null 2>&1; then
    ready=$((ready + 1))
    if [ "$ready" -ge 3 ]; then
      break
    fi
  else
    ready=0
  fi
  i=$((i + 1))
  sleep 1
done
if ! docker exec vita-external-postgres pg_isready -U vita -d vita >/dev/null 2>&1; then
  docker logs vita-external-postgres >&2 || true
  fail "External PostgreSQL did not become ready."
fi
i=0
while [ "$i" -lt 20 ]; do
  if docker exec vita-external-redis redis-cli --no-auth-warning -a "$redis_pass" ping 2>/dev/null | grep -q PONG; then
    break
  fi
  i=$((i + 1))
  sleep 1
done
if ! docker exec vita-external-redis redis-cli --no-auth-warning -a "$redis_pass" ping 2>/dev/null | grep -q PONG; then
  docker logs vita-external-redis >&2 || true
  fail "External Redis did not answer PING."
fi
policy=$(docker exec vita-external-redis redis-cli --no-auth-warning -a "$redis_pass" CONFIG GET maxmemory-policy)
printf '%s\n' "$policy" | grep -q noeviction || fail "External Redis is not using noeviction."

echo "Starting the API and web app with COMPOSE_PROFILES empty..."
compose_with up -d --wait api web

running=$(compose_with ps --services | tr -d '\r' | sort | tr '\n' ' ')
if [ "$running" != "api web " ]; then
  printf 'Running services: %s\n' "$running" >&2
  fail "External mode started a service other than api and web."
fi
if docker ps -a --format '{{.Names}}' | grep -q 'vita-prod-postgres'; then
  fail "Bundled PostgreSQL was created while COMPOSE_PROFILES was empty."
fi
if docker ps -a --format '{{.Names}}' | grep -q 'vita-prod-redis'; then
  fail "Bundled Redis was created while COMPOSE_PROFILES was empty."
fi

health=$(curl -fsS http://127.0.0.1:3001/health)
printf '%s\n' "$health" | grep -q '"status":"ok"' || fail "API health failed against the external servers."
printf '%s\n' "$health" | grep -q '"database":"ok"' || fail "API did not reach external PostgreSQL."
printf '%s\n' "$health" | grep -q '"redis":"ok"' || fail "API did not reach external Redis."

migrations=$(
  docker exec vita-external-postgres \
    psql -U vita -d vita -tAc \
    "SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name;" \
    | tr -d '\r'
)
expected='20261211054311_init
20261211223000_add_instance_module
20261218160000_add_user_household_and_instance_settings'
if [ "$migrations" != "$expected" ]; then
  printf 'Applied migrations:\n%s\n' "$migrations" >&2
  fail "External PostgreSQL did not receive the committed migrations."
fi

page=$(curl -fsS http://127.0.0.1:3000/)
printf '%s\n' "$page" | grep -q 'external.example:3999' || fail "Web app did not use the external-mode API URL."
if printf '%s\n' "$page" | grep -q 'localhost:3001'; then
  fail "Web app served a localhost API URL in external mode."
fi

echo "External PostgreSQL 13 and Redis 6.2 answered with the bundled services off."
