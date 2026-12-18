#!/bin/sh
# Write a throwaway production env for CI and the local smoke scripts.
# The passwords are fixtures. Do not copy this file to a household server.
set -eu

out=${1:?usage: prod-test-env.sh <path>}

cat >"$out" <<'EOF'
COMPOSE_PROFILES=bundled
VITA_VERSION=latest
API_PORT=3001
WEB_PORT=3000
POSTGRES_USER=vita
POSTGRES_PASSWORD=ci-only-postgres-password
POSTGRES_DB=vita
DATABASE_URL=postgresql://vita:ci-only-postgres-password@postgres:5432/vita
REDIS_PASSWORD=ci-only-redis-password
REDIS_URL=redis://:ci-only-redis-password@redis:6379
SESSION_SECRET=ci-only-session-secret-0123456789abcd
NEXT_PUBLIC_API_URL=http://localhost:3001
WEB_ORIGIN=http://localhost:3000
EOF
