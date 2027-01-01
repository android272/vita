# Vita

Self-hosted personal kitchen and health platform ([myvita.dev](https://myvita.dev)). Phase 1 is the web app plus an installable PWA. This repository is a Turborepo and pnpm monorepo.

Vita is in early pre-release development. Things may change dramatically, and updates may require wiping the database. Vita is not ready for real-world use yet.

## Docker Compose

Docker Compose is the primary way to run Vita locally. It starts PostgreSQL, Redis, the API, and the web app, with the repository mounted into the API and web containers so source changes reload.

### Prerequisites

- Docker Engine with the Compose plugin

### Start

From a clean clone:

```bash
cp .env.example .env
docker compose up --build
```

The first start builds the dev image. Later starts can omit `--build` until `package.json`, `pnpm-lock.yaml`, or the Dockerfile changes.

Published ports bind to `127.0.0.1`:

| Service    | Address               |
| ---------- | --------------------- |
| Web        | http://localhost:3000 |
| API        | http://localhost:3001 |
| PostgreSQL | localhost:5432        |
| Redis      | localhost:6379        |

`GET /` on the API is a process liveness check. `GET /health` reports the API, PostgreSQL, and Redis: 200 when both dependencies answer, 503 with an error message when either does not. The API container applies Prisma migrations before it listens. A fresh database has no login. `GET /setup/status` reports whether the first admin exists, and `POST /setup` creates that admin and names the household. An instance admin then adds the other accounts. See [docs/auth.md](docs/auth.md). The web app opens setup on a fresh instance, then the login page. After sign-in it renders the household shell. Global navigation is Home, the app drawer, the workspace switcher, search, and Settings. The phone bar has at most five of those destinations. A module that is turned off leaves the drawer, switcher, and search. Instance admins change that from Settings → Modules. Settings → Units is open to every signed-in member: admins edit volume, weight, and length, and other members see the effective values. Redis has no password in this dev stack. The API uses it for the BullMQ job runner. See [docs/jobs.md](docs/jobs.md).

`.env.example` lists every variable. The values are local defaults, not production secrets. `.env` is gitignored. Inside Compose, `DATABASE_URL` uses the `postgres` hostname and `REDIS_URL` uses the `redis` hostname. `NEXT_PUBLIC_API_URL` is the URL the browser uses to call the API, so it stays on `localhost`. `WEB_ORIGIN` is the browser origin the API allows through CORS. It must match the address you open, including the port.

Edits under `apps/` and `packages/` reload in the containers. Shared packages are rebuilt when a container starts and then watched. After dependency changes, run `docker compose up --build` again.

### Stop

Stop the containers and keep volumes:

```bash
docker compose stop
```

Stop and remove the containers and network, keeping named volumes:

```bash
docker compose down
```

### Reset

Remove the containers, the network, and named volumes. This deletes Postgres data, Redis data, and the per-service dependency volumes:

```bash
docker compose down -v
```

## Production

Household installs use `docker-compose.prod.yml`. It pulls `ghcr.io/android272/vita-api` and `ghcr.io/android272/vita-web` (tags `latest`, `edge`, `sha-<commit>`, and semver on release tags). Copy `.env.production.example` to `.env`, fill in the blank secrets, then:

```bash
cp .env.production.example .env
docker compose -f docker-compose.prod.yml up -d
```

`.env.example` is the development file. Its database password is public. The production example leaves passwords and `SESSION_SECRET` blank.

The API container runs `prisma migrate deploy` before it listens, and retries while PostgreSQL is still starting. On a fresh database that applies every committed migration. On a later start it applies only pending migrations. If the database cannot be reached, or a migration fails, the API exits and does not serve traffic.

`NEXT_PUBLIC_API_URL` is set when the web container starts and read on each request, so one image serves any host. Set it to the URL the browser uses, and set `WEB_ORIGIN` to the origin of the web app. With `COMPOSE_PROFILES=bundled`, PostgreSQL 17 and Redis 7 run as their own containers on named volumes and are not published on the host. Clear that profile and point `DATABASE_URL` and `REDIS_URL` at servers you already run. Vita supports PostgreSQL only (13 or newer). Redis 6.2 or newer, with `maxmemory-policy noeviction`.

Building from this repository instead of pulling GHCR is `docker-compose.prod.build.yml`. Synology Container Manager, backup, restore, and reverse-proxy labels are in [docs/production.md](docs/production.md).

## Prerequisites without Docker

- Node.js 22 (see `.nvmrc`)
- pnpm 10.33.4

Enable Corepack and it will use the `packageManager` field:

```bash
corepack enable
corepack prepare pnpm@10.33.4 --activate
```

## Scripts

From the repository root:

| Command          | What it does                                   |
| ---------------- | ---------------------------------------------- |
| `pnpm install`   | Install workspace dependencies                 |
| `pnpm build`     | Build every package and app                    |
| `pnpm lint`      | Run ESLint through Turborepo, then Prettier    |
| `pnpm typecheck` | Typecheck through Turborepo                    |
| `pnpm test`      | Run unit tests through Turborepo               |
| `pnpm test:db`   | Apply Prisma migrations and run database tests |
| `pnpm test:jobs` | Run the BullMQ job runner tests against Redis  |
| `pnpm dev`       | Start the API and the web app together         |

The API listens on port 3001. `GET /` is liveness. `GET /health` checks PostgreSQL and Redis. Password login is `POST /auth/login`, with the session stored in PostgreSQL and returned as an httpOnly cookie. See [docs/auth.md](docs/auth.md). The web app listens on port 3000. A new instance opens the setup wizard, which creates the admin and household, asks for default volume, weight, and length units, and then opens the login page. After sign-in it renders the household shell. Navigation is Home, the app drawer, the switcher, search, and Settings, not a tab for every module. Instance admins manage people on Users and turn modules on or off under Settings → Modules. Settings → Units shows the household unit systems to every signed-in member. The typed API client is hand-written in `packages/core` (`createApiClient`); the API does not publish an OpenAPI document. See [docs/MODULES.md](docs/MODULES.md).

Run one app at a time with `pnpm --filter @vita/api dev` or `pnpm --filter @vita/web dev`.

Next.js telemetry is disabled with `NEXT_TELEMETRY_DISABLED=1` in `apps/web/.env`, the web package scripts, and CI. Turborepo telemetry is disabled with `TURBO_TELEMETRY_DISABLED=1` on the root scripts. Put Compose settings in `.env` and other local secrets in `.env.local`. Both are gitignored.

## Database

PostgreSQL is the source of truth. Prisma lives in `apps/api`. Column conventions, soft delete, and the migration commands are in [docs/data-conventions.md](docs/data-conventions.md).

Create a migration on the host, against the published Postgres port:

```bash
docker compose up -d postgres
DATABASE_URL=postgresql://vita:vita@127.0.0.1:5432/vita pnpm --filter @vita/api prisma:migrate
```

`docker compose up` applies committed migrations with `prisma migrate deploy` before the API listens. Do not use `migrate dev` inside Compose. It can reset the database.

Run the database tests on the host. Redis has to be up as well, because `GET /health` checks it:

```bash
docker compose up -d postgres redis
DATABASE_URL=postgresql://vita:vita@127.0.0.1:5432/vita REDIS_URL=redis://127.0.0.1:6379 pnpm test:db
```

Or inside the API container, which already has `DATABASE_URL` pointed at the `postgres` service:

```bash
docker compose run --rm api pnpm --filter @vita/api test:db
```

The job runner is documented in [docs/jobs.md](docs/jobs.md).

## Modules

Feature modules register with the API and can be enabled or disabled for the whole instance. A new instance uses each manifest's `defaultEnabled`. Core kitchen modules set that to true, and `sample` sets it to false. An enablement row that already exists is left as stored. `GET /modules` lists every registered module, including ones that are off. `PATCH /modules/:id` with `{ "enabled": true }` or `{ "enabled": false }` changes one. How to add a module, and the rule that modules do not call each other, is in [docs/MODULES.md](docs/MODULES.md). The platform specs are indexed in [AGENTS.md](AGENTS.md).

## Layout

- `apps/api` — NestJS API
- `apps/web` — Next.js App Router, Tailwind, and the Phase 1 web client
- `packages/contracts` — Vita Core module contracts (`@vita/contracts`)
- `packages/types` — shared TypeScript types
- `packages/core` — shared helpers and pure nutrition calculation (`@vita/core`)
- `packages/ui` — shared React components
- `packages/units` — cooking units, conversions, display, and parsing (`@vita/units`)

Unit conversion is a pure package: volume stays in volume, mass stays in mass, and volume converts to mass only with an explicit density. Precision and rounding are documented in [packages/units/README.md](packages/units/README.md).

Recipe nutrition totals are pure functions in `@vita/core` (`calculateRecipeNutrition`). Mass, volume, portion, and partial-result rules are in [docs/nutrition-data.md](docs/nutrition-data.md).

Shared TypeScript, ESLint, and Prettier configuration lives at the repository root (`tsconfig.base.json`, `eslint.config.mjs`, `prettier.config.mjs`).

GitHub Actions runs build, lint, typecheck, unit tests, database tests, and job tests on pull requests to `main`. A separate job builds the production API and web images for linux/amd64 with `docker-compose.prod.build.yml`, runs them with `docker-compose.prod.yml` against a fresh database (including a `pg_dump` restore), and repeats the run against external PostgreSQL 13 and Redis 6.2. That job does not publish the images. Pushes to `main` and version tags publish `ghcr.io/android272/vita-api` and `ghcr.io/android272/vita-web`. Image names, tags, platforms, and how to pull them are in [docs/production.md](docs/production.md).
