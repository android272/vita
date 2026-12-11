#!/bin/sh
# Nest's watch mode can leave the old process bound to PORT inside Docker.
# Apply migrations, compile with tsc, then let Node restart when the output changes.
set -eu
cd /app

echo "Generating Prisma Client..."
if ! pnpm --filter @vita/api exec -- prisma generate; then
  echo "Prisma Client generation failed." >&2
  exit 1
fi

echo "Applying database migrations..."
if ! pnpm --filter @vita/api exec -- prisma migrate deploy; then
  echo "Database migration failed. Check DATABASE_URL and that PostgreSQL is reachable." >&2
  exit 1
fi

pnpm --filter @vita/api exec -- tsc \
  -p tsconfig.build.json \
  --watch \
  --preserveWatchOutput \
  --pretty false &
watcher=$!

i=0
while [ ! -f apps/api/dist/main.js ]; do
  i=$((i + 1))
  if [ "$i" -gt 150 ]; then
    echo "API did not emit apps/api/dist/main.js." >&2
    exit 1
  fi
  if ! kill -0 "$watcher" 2>/dev/null; then
    echo "API TypeScript watch exited before emitting apps/api/dist/main.js." >&2
    exit 1
  fi
  sleep 0.2
done

exec pnpm --filter @vita/api exec -- node --watch dist/main.js
