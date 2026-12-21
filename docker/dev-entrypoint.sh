#!/bin/sh
# Prepare the mounted workspace, then replace this shell with the service command.
set -eu

cd /app

if [ ! -f /home/node/vita-image-stamp ]; then
  echo "Dev image is missing /home/node/vita-image-stamp. Rebuild with: docker compose build" >&2
  exit 1
fi

if [ ! -f node_modules/.vita-image-stamp ] \
  || ! cmp -s /home/node/vita-image-stamp node_modules/.vita-image-stamp; then
  echo "Installing workspace dependencies..."
  if ! pnpm install --frozen-lockfile; then
    echo "pnpm install failed. Rebuild the dev image with: docker compose build" >&2
    exit 1
  fi
  cp /home/node/vita-image-stamp node_modules/.vita-image-stamp
else
  echo "Workspace dependencies match this image."
fi

echo "Building shared packages..."
if ! pnpm exec turbo --no-update-notifier run build \
  --ui=stream \
  --output-logs=full \
  --force \
  --cache-dir=/tmp/vita-turbo \
  --filter=@vita/contracts \
  --filter=@vita/types \
  --filter=@vita/core \
  --filter=@vita/ui \
  --filter=@vita/units; then
  echo "Shared package build failed." >&2
  exit 1
fi

for built in \
  packages/contracts/dist/index.js \
  packages/types/dist/index.js \
  packages/core/dist/index.js \
  packages/ui/dist/index.js \
  packages/units/dist/index.js
do
  if [ ! -f "$built" ]; then
    echo "Missing build output ${built}." >&2
    exit 1
  fi
done

# Watch shared packages in the background. exec below replaces this shell, and
# the watchers keep compiling into this container's dist volumes.
watch_package() {
  package_name="$1"
  echo "Watching ${package_name}..."
  pnpm --filter "$package_name" exec -- tsc \
    -p tsconfig.build.json \
    --watch \
    --preserveWatchOutput \
    --pretty false &
}

watch_package @vita/contracts
watch_package @vita/types
watch_package @vita/core
watch_package @vita/ui
watch_package @vita/units

if [ "$#" -eq 0 ]; then
  echo "No command given to the dev entrypoint." >&2
  exit 1
fi

exec "$@"
