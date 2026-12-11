#!/bin/sh
# Nest's watch mode can leave the old process bound to PORT inside Docker.
# Compile with tsc, then let Node restart the process when the output changes.
set -eu
cd /app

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
