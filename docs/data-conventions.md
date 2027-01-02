# Data conventions

PostgreSQL is the single source of truth. Prisma in `apps/api` owns the schema. These rules apply to later tables. User-data tables use every rule below. `InstanceModule` is instance configuration and differs where this document says so.

## Identifiers

Primary keys are UUIDs generated in PostgreSQL with `gen_random_uuid()`.

```prisma
id String @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
```

UUID is the id type because Postgres stores it natively and Postgres 13+ provides `gen_random_uuid()` without an extension. The default lives in the database, so inserts that bypass Prisma Client still get an id. Do not use `cuid` or autoincrement integers for new tables.

## Timestamps

Nearly every table has:

```prisma
createdAt DateTime @default(now()) @db.Timestamptz(6)
updatedAt DateTime @updatedAt @db.Timestamptz(6)
```

Both columns are `timestamptz`. Prisma sets `updatedAt` on create and on update.

## Soft delete

User data is soft-deleted. Add:

```prisma
deletedAt DateTime? @db.Timestamptz(6)
```

`deletedAt` null means the row is active. A timestamp means it is deleted. Do not hard-delete user data from repositories.

Reads go through `whereNotDeleted()` in `apps/api/src/repository/where-active.ts`. That helper forces `deletedAt: null`. There is no global Prisma filter, so a query that forgets the helper can still see deleted rows. Repository methods for user data must use the helper. `UserDataRecordRepository` is the reference implementation.

Imported reference data, including USDA FoodData Central, Canadian Nutrient File, and Open Food Facts rows, is not user data. Those tables do not need `deletedAt`.

## Instance configuration

`InstanceModule` stores whether a registered module is enabled on this instance. It uses a UUID primary key, `createdAt`, and `updatedAt`. It does not use `deletedAt` or `createdById`. Disabling a module sets `enabled` to false and keeps the row, so the choice survives a restart. The manifest id lives in `moduleId`. See [MODULES.md](MODULES.md).

`InstanceSetting` stores other instance configuration as a case-sensitive `key` and a JSONB `value`. It uses the same id and timestamps, and it does not use `deletedAt` or `createdById`. Keys are trimmed and cannot contain whitespace. This table does not ship with default rows. First-run setup writes `volumeUnitSystem`, `weightUnitSystem`, and `lengthUnitSystem` as the JSON strings `IMPERIAL` or `METRIC`. US, Liberia (`LR`), and Myanmar (`MM`) are `IMPERIAL` for all three. Every other region, and a missing or unparseable locale, is `METRIC`. An explicit `unitSystem` on setup sets all three, and a named dimension replaces that preset. `unitSystem` is also stored: it matches the three when they agree, and it matches `volumeUnitSystem` when they do not. A missing dimension key falls back to `unitSystem`, then to `METRIC`. A stored value that is not one of those two strings is an error.

`InstanceModule.volumeUnitSystem`, `weightUnitSystem`, and `lengthUnitSystem` are that module's overrides. `NULL` inherits the instance default for that dimension. `unitSystem` matches those three when they are the same value, and is null when they differ or are all unset. The columns are nullable and have no default other than null, so a newly registered module inherits. Disabling a module does not clear the overrides.

`InstanceModule.enabled` is admin Disabled. It is not Locked and it is not Hidden.

`HouseholdSetting`, `ModuleSetting`, and `UserSetting` store declared settings. They are configuration: UUID id, `createdAt`, `updatedAt`, and no `deletedAt`. Clearing a setting deletes the row so resolution falls through. `HouseholdSetting` and `UserSetting` require `householdId`. `ModuleSetting` does not. Unit default keys are not written to these tables. `UserModulePrivacy` stores that user's `locked` and `hidden` booleans for one module. It is not `enabled`, and it is removed with the user or household. Phase 1 does not unlock a locked module or hide it from navigation.

## Accounts

`User` is a User identity. Login is optional. It has no `householdId`. Membership in a household is `HouseholdMember`. Credentials live on `AuthCredential`, not on the identity row. A non-login identity can exist and later activate login without losing records or changing the user id.

| Column         | Meaning                                                                                                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `email`        | Optional login identity. Unique. Stored trimmed and lowercased.                                                                                                                                                                 |
| `username`     | Optional login identity. Unique. Stored trimmed and lowercased.                                                                                                                                                                 |
| `displayName`  | Name shown to people. Required.                                                                                                                                                                                                 |
| `role`         | Instance role, `ADMIN` or `MEMBER`. It covers instance settings and module administration. It is not the role inside a household. Module action checks are `AuthorizationService` in [MODULES.md](MODULES.md), not this column. |
| `active`       | `true` until the identity is deactivated. The row stays so later food log entries can reference it. Lifecycle states beyond this flag wait for the still-open lifecycle policies.                                               |
| `accountState` | `IDENTITY_ONLY`, `LOGIN_ENABLED`, `LOGIN_SUSPENDED`, `DEACTIVATED`, or `PENDING_DELETION`. Existing `active` checks stay. Deactivate sets `DEACTIVATED`.                                                                        |
| `passwordHash` | Deprecated copy of the password hash. Nullable. The auth layer writes an argon2id hash to `AuthCredential` and keeps this copy in sync. This table does not hash passwords. Login reads the credential first.                   |

A login-capable identity needs at least one of `email` or `username`. An `IDENTITY_ONLY` identity may omit both. The user repository rejects a login row with neither. PostgreSQL unique indexes allow many nulls, so several members can omit email, or omit username, as long as the other identity is unique.

Accounts are not soft-deleted. Deactivate sets `active` to false, and reactivate sets it back to true. That matches member management, which turns a member off and on again. Content tables still use `deletedAt`. The repository does not enforce last-admin protection. That belongs to the admin service.

`UserRepository` creates a member, finds one by id, email, or username (including inactive members), lists accounts, and deactivates or reactivates. HTTP handlers must return `UserAccount` from `@vita/types`, which has no `passwordHash`. Do not log the hash. Last-admin protection, session revocation, and the password policy live in the setup and user services, not in this repository.

`User.role` is the instance role, `ADMIN` or `MEMBER`. Password login and the session cookie are documented in [auth.md](auth.md). The module route uses that session and allows only instance `ADMIN`.

## Households

`Household` is a name, a UUID id, and timestamps. PostgreSQL allows more than one row. There is no `deletedAt`.

`HouseholdMember` links `userId` to `householdId`. The pair is unique. `HouseholdMember.role` is `ADMIN` or `MEMBER` inside that household. It is a different column from `User.role`. The same person can belong to more than one household and hold a different role in each.

`bootstrapHousehold` in `apps/api/src/repository/bootstrap-household.ts` is the Phase 1 seed helper. It creates the earliest household when the instance has none, and a later call returns that household without renaming it. `HouseholdRepository.create` adds another household. `HouseholdRepository.addMember` adds a user to a household. `POST /setup` is what names the household for a new install: it creates the earliest household, or renames that household when one already exists, and links the first admin to it. Do not insert a household from a migration.

Phase 1 UI uses that default household. New members join it. A household switcher, invites, and cross-household sharing stay later work.

## Sessions

`Session` is a login session, not user content. It has no `deletedAt`. `tokenHash` is the SHA-256 of the cookie token. The raw token is not stored. `householdId` is the active household for that session and is null when the user has no membership. Logout sets `revokedAt` and keeps the row. Expired rows are ignored. See [auth.md](auth.md).

## Data scoping

- Instance-wide tables, including imported nutrition data, `InstanceSetting`, and `InstanceModule`, have no `householdId`.
- Household-scoped tables (recipes, pantry, meal plans, shopping lists, and later shared kitchen records) carry a required `householdId`. API queries scope them by the signed-in user's active household.
- Personal tables carry `userId`. Food log entries carry `userId` and, in Phase 1, are visible to the household. Core v2 makes Food Log Personal by default. The migration choice for existing entries is still open. Do not add food-log privacy columns in Phase 1.
- `FileAsset` is household-scoped and may also set `userId` when the file is personal. A personal file is visible only to that user. The bytes live on the uploads volume (`UPLOADS_DIR`), not in the row.
- `WorkspaceState` is per user. It carries `userId` and no `householdId`. Phase 1 stores one row per user and module under `workspaceKey` `default`. It is UI state, not a health record, and has no `deletedAt`.
- The household `Food` catalog holds both scopes in one table. `USER` rows require `householdId`. Imported `USDA_FDC`, `CNF`, `OPEN_FOOD_FACTS`, and `VITA` rows are instance-wide and leave `householdId` null. See [nutrition-data.md](nutrition-data.md).

## Attribution

When a row records who created it, store:

```prisma
createdById String? @db.Uuid
createdBy   User?   @relation(fields: [createdById], references: [id], onDelete: Restrict)
```

`createdById` is an optional foreign key to `User` on Core tables, or a scalar user id on module tables. It is attribution: who created the row. It is not ownership. `ON DELETE RESTRICT` keeps the identity while a Core row still points at them. Deactivation does not delete the identity, so rows keep their creator.

`updatedById` records who last changed the row. Services set it from the acting user on mutations.

There are two ownership scopes: Personal and Household. Shared kitchen records belong to a household. Give them a required `householdId`. `createdById` on those rows does not make the creator the owner. Do not put `userId` on those rows to scope them. Food log entries carry `userId` for the person who ate, plus `createdById` for the person who logged the entry. `ShoppingItem` still stores its creator in `createdBy`. A private household record stays household-owned and has a privacy controller.

## Metadata

Add an optional JSONB column when a table needs room for fields that are not part of the model yet:

```prisma
metadata Json? @db.JsonB
```

Use it for sparse, forward-looking data. Do not hide columns that the application already queries.

## Names

Prisma model and field names are the table and column names. Prisma quotes them, so they stay camelCase in PostgreSQL. Do not add `@map` or `@@map` unless a later migration has a specific reason and updates this document.

## Reference table

`UserDataRecord` is the first user-data table. It carries every convention above so the initial migration and the repository test have a real row. Later product tables copy these columns. They do not store their data in `UserDataRecord`.

`AuditEvent` is append-only Core history, not ordinary user content. It has a UUID id and `occurredAt`. It does not use `updatedAt` or `deletedAt`. PostgreSQL triggers reject `UPDATE` and `DELETE`.

## Migrations

During pre-release, migrations may be edited or replaced, including previously merged ones, as long as a fresh database sets up cleanly. Do not preserve existing data across versions unless an issue explicitly asks for it. See the [Pre-release policy](../AGENTS.md#pre-release-policy).

Schema folder: `apps/api/prisma/schema/` (`core.prisma`, `reference-data.prisma`, `nutrition.prisma`, plus `<moduleId>.prisma` when a module owns tables). Ownership rules: [DATA_MODEL.md](DATA_MODEL.md) sections 4.1 and 4.2. Check them with `pnpm --filter @vita/api schema:ownership`.

Config: `apps/api/prisma.config.ts`. It reads `DATABASE_URL` from the environment, then from the repository root `.env`, then from `apps/api/.env`.

| Command                                   | Where to run it                 | What it does                                                                               |
| ----------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------ |
| `pnpm --filter @vita/api prisma:migrate`  | Host, against Postgres          | Creates a migration from the schema and applies it. This is `prisma migrate dev`.          |
| `pnpm --filter @vita/api prisma:deploy`   | Compose, CI, and `pnpm test:db` | Applies committed migrations. This is `prisma migrate deploy`.                             |
| `pnpm --filter @vita/api prisma:generate` | After a schema change           | Regenerates the Prisma Client into `apps/api/src/generated`. That directory is gitignored. |

`prisma` and `@prisma/client` stay on Prisma ORM 7. The npm `latest` tag of the `prisma` package may point at a later pre-release that does not provide `migrate`.

The API container runs `prisma migrate deploy` before it listens. A failed migration stops the container and prints the error. `migrate dev` is not used inside Compose because it can reset the database.

Host-side `DATABASE_URL` for the published port:

```bash
postgresql://vita:vita@127.0.0.1:5432/vita
```

Inside Compose the API uses hostname `postgres`, which is the default in `.env.example`.

## API status

`GET /` only checks that the API process is up. It does not touch the database or Redis.

`GET /health` checks the API, PostgreSQL (`SELECT 1`), and Redis (`PING`).

- `200` with `status: "ok"`, `checks.database: "ok"`, and `checks.redis: "ok"` when both answer.
- `503` with `status: "error"` when either does not. `checks.database` and `checks.redis` each say `"ok"` or `"error"`. The `error` string includes `Database is unreachable:` for PostgreSQL and `Redis is unreachable:` for Redis. Both appear, database first, when both fail.

A missing or non-PostgreSQL `DATABASE_URL` stops the process at startup. An unreachable database does not. A missing or invalid `REDIS_URL` also stops the process. An unreachable Redis does not. The process stays up so `/health` can report the failure. The Docker healthcheck calls `/health`, so Compose marks the API unhealthy until PostgreSQL and Redis both answer.

Connection errors are logged. Messages returned by `/health` redact `postgresql://` and `redis://` URLs so a password in the connection string is not echoed. The job runner that uses Redis is documented in [jobs.md](jobs.md). Module enablement is documented in [MODULES.md](MODULES.md).

## Tests

`pnpm test` does not need PostgreSQL or Redis. It checks account input rules, the public user view (no password hash), password hashing, the password policy, session cookies, the login rate limit, and the household and setting validators. `pnpm test:db` applies migrations and then checks that `PrismaService` connects, that `UserDataRecordRepository` hides a soft-deleted row, and that a `createdById` must reference a real user. It also checks the default household, a second household, memberships, user create/find/deactivate, instance settings, password login, first-run setup, and admin user management. It requests `GET /health`, which checks Redis, so Redis has to be up.

```bash
docker compose up -d postgres redis
DATABASE_URL=postgresql://vita:vita@127.0.0.1:5432/vita REDIS_URL=redis://127.0.0.1:6379 pnpm test:db
```

The same test runs inside the API container:

```bash
docker compose run --rm api pnpm --filter @vita/api test:db
```

CI starts Postgres 17 and Redis 7 and runs `pnpm test:db` with `DATABASE_URL` and `REDIS_URL` pointed at those services. `pnpm test:jobs` is described in [jobs.md](jobs.md).
