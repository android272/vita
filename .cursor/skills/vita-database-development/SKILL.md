---
name: vita-database-development
description: >-
  Change Vita's PostgreSQL schema, Prisma layout, or migrations under the
  single Core runner. Use when adding tables, relations, indexes, or a
  migration, or when a module needs data another module already owns.
---

# Vita database development

Read [docs/DATA_MODEL.md](../../../docs/DATA_MODEL.md) and [docs/data-conventions.md](../../../docs/data-conventions.md) first.

## Checklist

1. Name the owner. Core owns identity, sessions, settings, `InstanceModule`, `WorkspaceState`, `FileAsset`, and the household `Food` catalog. Each feature module owns only its file.
2. Schema files live in `apps/api/prisma/schema/core.prisma` and `apps/api/prisma/schema/<moduleId>.prisma`. Use the one Core migration directory `apps/api/prisma/migrations`.
3. New user-content tables use UUID `gen_random_uuid()`, `createdAt`, `updatedAt`, and `deletedAt`. Instance config does not use `deletedAt`. Household tables require `householdId`. Instance tables do not have it.
4. Cross-module needs go through the owner's service or a versioned event. Store a public id if the contract allows. Do not add columns to someone else's model.
5. `Recipe.moduleId` defaults to `recipes`. Do not create a second recipe table for a later module.
6. Shopping visibility (`HOUSEHOLD`, `PRIVATE`, `SELECTED_USERS`) is on the shopping models and checked on every read, write, and check-off.
7. Migrations are deterministic, applied with `prisma migrate deploy` by the API, and never a second runner at module startup.
8. Add a test that another household cannot read the rows, and that disable does not delete them.

## Ownership lint

A module PR may change `prisma/schema/<moduleId>.prisma` and a migration. It must not change another module's models. `core.prisma` and `core-*.prisma` are Core-only. `pnpm --filter @vita/api schema:ownership` enforces that, including in CI. Wave 1 nutrition issues (#21–#24, #52) follow this ownership and add migrations to the single history.

## Anti-patterns

- A module-private database, food table, photo blob column, or upload stack.
- Shopping code writing pantry tables. Publish `shopping.item.purchased` instead.
- Cascading a location delete into stock without an explicit product rule.
- Trusting a household id from the client.
- `cuid` or autoincrement primary keys.
- Putting secrets, health notes, or private shopping bodies into `WorkspaceState`.
