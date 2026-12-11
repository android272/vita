#!/bin/sh
# Start the Next.js standalone server.
# Docker sets HOSTNAME to the container id. Next binds that name, which
# does not accept the healthcheck on 127.0.0.1. Bind every interface so
# one image works behind any host or reverse proxy.
# NEXT_PUBLIC_API_URL is read when a request is served. It is not set here.
set -eu

cd /app

if [ ! -f apps/web/server.js ]; then
  echo "Web image is missing apps/web/server.js." >&2
  exit 1
fi

export HOSTNAME=0.0.0.0
export PORT="${PORT:-3000}"

exec node apps/web/server.js
