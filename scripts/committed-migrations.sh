#!/bin/sh
# Print committed Prisma migration names, one per line.
# A migration is a directory under apps/api/prisma/migrations that contains
# migration.sql. Names are sorted with C collation so they match PostgreSQL
# ORDER BY migration_name for these ASCII directory names. The production
# smoke scripts compare this list with the rows applied on a fresh database.
set -eu

root=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
migrations_dir=$root/apps/api/prisma/migrations

if [ ! -d "$migrations_dir" ]; then
  echo "Prisma migrations directory is missing: $migrations_dir" >&2
  exit 1
fi

found=$(
  find "$migrations_dir" -mindepth 2 -maxdepth 2 -type f -name migration.sql
)

if [ -z "$found" ]; then
  echo "No committed Prisma migrations were found in $migrations_dir." >&2
  exit 1
fi

printf '%s\n' "$found" | sed 's|.*/\([^/]*\)/migration.sql$|\1|' | LC_ALL=C sort
