#!/bin/sh
# Apply committed Prisma migrations, then start the API.
# `prisma migrate deploy` is safe on every start: it applies pending
# migrations and leaves an up-to-date database unchanged. It does not
# generate new migrations and it does not reset data.
#
# Bundled PostgreSQL is a separate container and may still be starting.
# Retry only when the server cannot be reached. A migration error stops
# the process on the first attempt.
set -eu

if [ -z "${DATABASE_URL:-}" ]; then
  echo "DATABASE_URL is not set. Set it to a PostgreSQL connection string before starting the API." >&2
  exit 1
fi

cd /app/apps/api

if [ ! -f node_modules/.bin/prisma ]; then
  echo "Prisma CLI is missing from the API image, so migrations cannot run." >&2
  exit 1
fi

log=/tmp/vita-migrate.log
attempt=1
max_attempts=30

while [ "$attempt" -le "$max_attempts" ]; do
  echo "Applying database migrations..."
  if ./node_modules/.bin/prisma migrate deploy >"$log" 2>&1; then
    cat "$log"
    rm -f "$log"
    break
  fi
  cat "$log" >&2
  if
    [ "$attempt" -eq "$max_attempts" ] ||
      ! grep -E -q 'P1001|Can'\''t reach database server|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|Connection refused' "$log"
  then
    rm -f "$log"
    echo "Database migration failed. Check DATABASE_URL and that PostgreSQL is reachable." >&2
    exit 1
  fi
  rm -f "$log"
  echo "PostgreSQL is not reachable yet. Retrying (${attempt}/${max_attempts})..." >&2
  attempt=$((attempt + 1))
  sleep 2
done

exec node dist/main.js
