# Data conventions

PostgreSQL is the single source of truth. Prisma in `apps/api` owns the schema. These rules apply to every later table.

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

Imported reference data, including USDA FoodData Central rows, is not user data. Those tables do not need `deletedAt`.

## Ownership

When a household member owns a row, store:

```prisma
createdById String? @db.Uuid
```

The foreign key to `User` arrives with the user model. Until then the column is a nullable UUID and is not a relation.

Shared kitchen records (recipes, pantry, meal plans, shopping lists) belong to the household, not to one member. Give them `createdById` only when a member actually owns that row. Food log entries record the member they belong to. Do not add food-log privacy columns in Phase 1.

One instance is one household. Do not add a household id to shared kitchen rows.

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

## Migrations

Schema: `apps/api/prisma/schema.prisma`.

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

`GET /` only checks that the API process is up. It does not touch the database.

`GET /health` checks the API and PostgreSQL (`SELECT 1`).

- `200` with `status: "ok"` and `checks.database: "ok"` when the database answers.
- `503` with `status: "error"`, `checks.database: "error"`, and an `error` string starting with `Database is unreachable:` when it does not.

A missing or non-PostgreSQL `DATABASE_URL` stops the process at startup. An unreachable database does not. The process stays up so `/health` can report the failure. The Docker healthcheck calls `/health`, so Compose marks the API unhealthy until PostgreSQL answers.

Connection errors are logged. Messages returned by `/health` redact `postgresql://` URLs so a password in `DATABASE_URL` is not echoed.

## Tests

`pnpm test` does not need PostgreSQL. `pnpm test:db` applies migrations and then checks that `PrismaService` connects and that `UserDataRecordRepository` hides a soft-deleted row.

```bash
docker compose up -d postgres
DATABASE_URL=postgresql://vita:vita@127.0.0.1:5432/vita pnpm test:db
```

The same test runs inside the API container:

```bash
docker compose run --rm api pnpm --filter @vita/api test:db
```

CI starts Postgres 17 and runs `pnpm test:db` with `DATABASE_URL` pointed at that service.
