#!/bin/sh
# Apply committed Prisma migrations, then start the API.
# `prisma migrate deploy` is safe on every start: it applies pending
# migrations and leaves an up-to-date database unchanged. It does not
# generate new migrations and it does not reset data.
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

echo "Applying database migrations..."
if ! ./node_modules/.bin/prisma migrate deploy; then
  echo "Database migration failed. Check DATABASE_URL and that PostgreSQL is reachable." >&2
  exit 1
fi

exec node dist/main.js
