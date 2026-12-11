# Vita

Self-hosted personal kitchen and health platform ([myvita.dev](https://myvita.dev)). Phase 1 is the web app plus an installable PWA. This repository is a Turborepo and pnpm monorepo.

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

`GET /` on the API returns a placeholder JSON status. The web app renders a placeholder home page. Redis has no password in this dev stack.

`.env.example` lists every variable. The values are local defaults, not production secrets. `.env` is gitignored. Inside Compose, `DATABASE_URL` uses the `postgres` hostname and `REDIS_URL` uses the `redis` hostname. `NEXT_PUBLIC_API_URL` is the URL the browser uses, so it stays on `localhost`.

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

| Command          | What it does                                     |
| ---------------- | ------------------------------------------------ |
| `pnpm install`   | Install workspace dependencies                   |
| `pnpm build`     | Build every package and app                      |
| `pnpm lint`      | Run ESLint through Turborepo, then Prettier      |
| `pnpm typecheck` | Typecheck through Turborepo                      |
| `pnpm test`      | Run unit and placeholder tests through Turborepo |
| `pnpm dev`       | Start the API and the web app together           |

The API listens on port 3001. `GET /` returns a placeholder JSON status. The web app listens on port 3000 and renders a placeholder home page.

Run one app at a time with `pnpm --filter @vita/api dev` or `pnpm --filter @vita/web dev`.

Next.js telemetry is disabled with `NEXT_TELEMETRY_DISABLED=1` in `apps/web/.env`, the web package scripts, and CI. Turborepo telemetry is disabled with `TURBO_TELEMETRY_DISABLED=1` on the root scripts. Put Compose settings in `.env` and other local secrets in `.env.local`. Both are gitignored.

## Layout

- `apps/api` — NestJS API
- `apps/web` — Next.js App Router, Tailwind, and the Phase 1 web client
- `packages/types` — shared TypeScript types
- `packages/core` — shared server-side helpers
- `packages/ui` — shared React components

Shared TypeScript, ESLint, and Prettier configuration lives at the repository root (`tsconfig.base.json`, `eslint.config.mjs`, `prettier.config.mjs`).

GitHub Actions runs build, lint, typecheck, and test on pull requests to `main`.
