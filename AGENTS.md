# AGENTS.md

## Project Overview

Vita is a self-hosted personal kitchen and health platform (myvita.dev). It centers on recipes, pantry inventory, meal planning, shopping lists, and food logging, with optional wellness modules. All data stays under the user’s control. The architecture is designed so new modules (and eventually plugins) can be added while sharing a single central database.

The data model is multi-household ready. Phase 1 UI stays single-household. Phase 1 is the web app plus an installable PWA. Decisions that override older drafts are in [Phase 1 decisions](#phase-1-decisions) below and in DESIGN.md sections 2, 3, 6, 7, 8, 9, 11, and 12. Read those before starting feature work.

## Phase 1 decisions

- **Clients:** Phase 1 is web + PWA. Flutter is deferred and is not part of Phase 1. Do not create `/apps/mobile`.
- **Household:** The database is multi-household ready. Instance-wide tables (USDA nutrition data, `InstanceSetting`, `InstanceModule`) have no `householdId`. Household-scoped tables (recipes, pantry, meal plans, shopping lists) carry a required `householdId`, and API queries scope them by the signed-in user's active household. Personal tables (food logs) carry `userId`. Phase 1 UI stays single-household: first-run setup creates one default household, new members join it, and a household switcher, invites, and cross-household sharing stay later work. `User.role` is the instance role (instance settings and modules). `HouseholdMember.role` is the role inside one household.
- **Auth:** Password login is built into Vita (admin and member roles). Sessions are rows in PostgreSQL. The browser gets an httpOnly cookie signed with `SESSION_SECRET`. `User.role` is the instance role and is what module administration checks. `HouseholdMember.role` is the role in the active household stored on the session. SuperTokens is optional and is not required. 2FA is optional later; login factors are the extension point.
- **Nutrition:** USDA FoodData Central is the first nutrition source. Import it into PostgreSQL from the bulk download. Do not call USDA, or any nutrition API, at runtime. Custom foods are allowed. Imports use three layers: staging in the source’s own shape, one plain-code translator per source, and Vita’s own food tables (DESIGN.md section 7.1). Recipes, the pantry, and the food log read those tables. Do not build a general-purpose mapping engine or a configuration language for translations.
- **Units:** All units are supported, with a default system (imperial or metric) and overrides at module and recipe level. There is no per-user unit preference in Phase 1.
- **Privacy:** Phase 1 does not enforce module permissions, food-log privacy, locked modules, or hidden modules. Modules may declare permissions; do not enforce them. The one Phase 1 privacy rule is per-item shopping list visibility: `HOUSEHOLD` (default), `PRIVATE` (creator only), or `SELECTED_USERS` (a join table of household members). Enforce it on every shopping read, write, and check-off (DESIGN.md sections 3.4, 6, and 12.1). Phase 2 adds permission enforcement and privacy options for the food log. Phase 3 adds locked and hidden modules.
- **Editing:** Everyone in the household can edit and delete shared items for now, including other members’ food log entries. A shopping item set to `PRIVATE` or `SELECTED_USERS` is editable only by the members that visibility allows (DESIGN.md 3.4).
- **Shopping → pantry:** Bought shopping items are added to the pantry by default, because the kitchen modules feed each other data. An instance setting controls this and defaults to on.
- **Later ideas:** Voting and ratings are optional later ideas, not Phase 1 work.

## Core Principles

- User owns and controls all data.
- Scope data for multiple households now. Keep Phase 1 UI on one default household. Do not add a household switcher, invites, or cross-household privacy UI in Phase 1.
- Modules access shared data through a clear service layer (no data silos). Kitchen modules feed each other: bought shopping items go into the pantry by default.
- Phase 1 does not enforce module permissions or food-log privacy. Any household member can edit and delete shared items they are allowed to see. Shopping list items the member cannot see are excluded (DESIGN.md 3.4 and 12.1). Phase 2 adds permission enforcement, admin control of module access, audit logging, and privacy options for the food log. Later phases add password-locked and hidden modules.
- Self-hosted first. No required cloud account or external service.
- Kitchen features must remain useful even if every health module is disabled.

## Tech Stack

- Backend: NestJS + TypeScript + Prisma
- Database: PostgreSQL (single source of truth; household-scoped rows carry `householdId`)
- Cache / Jobs: Redis + BullMQ
- Auth: built-in password login (SuperTokens optional, not required; 2FA optional later)
- Web: Next.js (App Router) + Tailwind, including a PWA in Phase 1
- Mobile / Desktop: Flutter, deferred (not part of Phase 1)
- Nutrition: USDA FoodData Central as the first source, imported locally
- Units: all units, with a default system and module or recipe overrides
- Monorepo: Turborepo + pnpm
- Deployment: Docker + Docker Compose
- Images: GitHub Container Registry (GHCR)

## Folder Structure

- `/apps/api` — NestJS backend
- `/apps/web` — Next.js frontend and Phase 1 PWA
- `/apps/mobile` — Flutter app, deferred. Do not create this directory in Phase 1.
- `/packages/` — shared packages (core, ui, types, units, individual modules)
- `/docs` — design documents and guides
- Root: docker-compose.yml, README.md, AGENTS.md, DESIGN.md

## Architecture Rules

- All modules go through a shared service / repository layer to access data. Modules do not call each other directly.
- Modules may declare the permissions they will need. Phase 1 records those declarations and does not enforce them. Per-item shopping list visibility is enforced; see Privacy below and DESIGN.md 3.4.
- Feature flags control which modules are enabled.
- Prefer extending shared entities over creating private data stores.
- Design new modules so they could later be extracted as plugins.
- Instance-wide tables have no `householdId`. Household-scoped tables carry a required `householdId` and are queried for the signed-in user's active household. Personal tables such as food log entries carry `userId` and are visible to that household in Phase 1. Do not scope shared kitchen records by user. Shopping list rows stay household-scoped; Phase 1 also filters them by per-item visibility (`HOUSEHOLD`, `PRIVATE`, or `SELECTED_USERS`) on every read, write, and check-off.
- Bought shopping items are added to the pantry by default.

### Vita Core platform-first

- Do not implement module-specific infrastructure when an equivalent Vita Core capability is intended to exist.
- Before implementing any module functionality, identify the Vita Core services and contracts it should use. If a required capability does not exist, determine whether it belongs in Vita Core or the module itself. Platform-level capabilities must be implemented as reusable infrastructure before modules depend on them.
- Do not create temporary, module-specific implementations of platform services that will require migration later. Do not bypass established contracts for convenience. All modules must remain compatible with the shared platform architecture.

## Coding Rules

- Write clear, readable TypeScript with explicit types.
- Prefer small functions and explicit error handling.
- Never silently fail.
- Comments only when the “why” is non-obvious.
- No telemetry, analytics, or external calls by default.
- No hardcoded secrets.

## Privacy & Permissions

- Phase 1 does not enforce module permissions. Do not add locked modules, hidden modules, or food-log privacy columns in Phase 1. Do enforce per-item shopping list visibility (`HOUSEHOLD` | `PRIVATE` | `SELECTED_USERS`) on every shopping read, write, and check-off. Do not add other per-user visibility in Phase 1.
- In Phase 1 every household member can view, edit, and delete shared items, including other members’ food log entries and shopping items they are allowed to see.
- Phase 2 adds permission enforcement, admin control of module access per user, audit logging of sensitive actions, and privacy options for the food log.
- Later phases add locked modules (visible but password-protected) and hidden modules (not shown until unlocked).
- Once those controls exist, do not bypass them.

## Testing

- Unit tests for core business logic (nutrition calculations, unit conversion, shopping list generation, and, from Phase 2, permission checks).
- Prefer tests that can run inside Docker.
- New features should include basic tests when practical.

## Git & PRs

- Clear commit messages: “feat: add pantry low-stock indicator”, “fix: correct meal plan shopping list generation”.
- PRs against main with a short summary of what changed and why.
- Link related issues.

## Never Do

- Do not add telemetry or third-party analytics without explicit approval.
- Do not hardcode secrets or API keys.
- Do not require a cloud account or external service for core functionality.
- Do not call USDA or any other nutrition service at runtime. Import nutrition data into PostgreSQL.
- Do not create data silos between modules.
- Do not enforce module permissions or food-log privacy in Phase 1. Do not bypass them once Phase 2 adds them.
- Do not add Flutter or create `/apps/mobile` in Phase 1.
- Do not require SuperTokens for login.
- Do not add voting or ratings in Phase 1.
- Do not add a household switcher, invites, or cross-household sharing UI in Phase 1. Do not omit `householdId` on household-scoped tables.

## Running Locally

Prefer `docker compose up` as the primary way to start the full stack. Copy `.env.example` to `.env`, then from the repository root:

```bash
docker compose up --build
```

That starts PostgreSQL, Redis, the API, and the web app. The API listens on port 3001 and the web app on port 3000. README.md documents stop, reset, and the published ports.

A household install uses `docker-compose.prod.yml` and `.env.production.example`. That file pulls `ghcr.io/android272/vita-api` and `ghcr.io/android272/vita-web`. Details are in [docs/production.md](docs/production.md).

To run without Docker, from the repository root:

```bash
pnpm install
pnpm build
pnpm dev
```

`pnpm dev` starts the API on port 3001 and the web app on port 3000. `GET /` on the API returns a placeholder status. The web app renders the household shell, and its navigation comes from `GET /modules`. `pnpm lint`, `pnpm typecheck`, and `pnpm test` run through Turborepo. Next.js telemetry is disabled with `NEXT_TELEMETRY_DISABLED=1`.
