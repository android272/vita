# Vita

Self-hosted personal kitchen and health platform ([myvita.dev](https://myvita.dev)). Phase 1 is the web app plus an installable PWA. This repository is a Turborepo and pnpm monorepo.

## Prerequisites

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

Next.js telemetry is disabled with `NEXT_TELEMETRY_DISABLED=1` in `apps/web/.env`, the web package scripts, and CI. Turborepo telemetry is disabled with `TURBO_TELEMETRY_DISABLED=1` on the root scripts. Put real secrets in `.env.local`, which is gitignored.

## Layout

- `apps/api` — NestJS API
- `apps/web` — Next.js App Router, Tailwind, and the Phase 1 web client
- `packages/types` — shared TypeScript types
- `packages/core` — shared server-side helpers
- `packages/ui` — shared React components

Shared TypeScript, ESLint, and Prettier configuration lives at the repository root (`tsconfig.base.json`, `eslint.config.mjs`, `prettier.config.mjs`).

GitHub Actions runs build, lint, typecheck, and test on pull requests to `main`.
