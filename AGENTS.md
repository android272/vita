# AGENTS.md

## Project Overview

Vita is a self-hosted personal kitchen and health platform (myvita.dev). It centers on recipes, pantry inventory, meal planning, shopping lists, and food logging, with optional wellness modules. All data stays under the user’s control. The architecture is designed so new modules (and eventually plugins) can be added while sharing a single central database.

The data model is multi-household ready. Phase 1 UI stays single-household. Phase 1 is the web app plus an installable PWA. Product scope is [DESIGN.md](DESIGN.md). Platform contracts are the six docs and the skills indexed below. Read those before starting feature work.

## Read this before feature work

[DESIGN.md](DESIGN.md) is the product vision, the kitchen and future-module overview, and the roadmap. These files are the platform specs:

| Read                                         | For                                                                      |
| -------------------------------------------- | ------------------------------------------------------------------------ |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Layers, services, registration, and build waves                          |
| [docs/DATA_MODEL.md](docs/DATA_MODEL.md)     | Ownership, Prisma layout, shared entities, `FileAsset`, `WorkspaceState` |
| [docs/MODULES.md](docs/MODULES.md)           | The nine module contracts and the registry that ships today              |
| [docs/UX.md](docs/UX.md)                     | Navigation, workspaces, and disabled / locked / hidden                   |
| [docs/UI.md](docs/UI.md)                     | Stone/sand tokens, light / dark / system theme, Lucide icons             |
| [docs/COMPONENTS.md](docs/COMPONENTS.md)     | Shared UI in `@vita/ui`                                                  |
| [.cursor/skills/](.cursor/skills/)           | Task rules for Grok Build                                                |

Skills:

- `vita-module-development`
- `vita-database-development`
- `vita-ui-development`
- `vita-command-integration`
- `vita-widget-development`
- `vita-platform-integration`
- `vita-testing`
- `vita-security-and-permissions`

Operational guides for the code on `main`: [docs/auth.md](docs/auth.md), [docs/data-conventions.md](docs/data-conventions.md), [docs/jobs.md](docs/jobs.md), [docs/production.md](docs/production.md).

When a skill and a spec disagree, the spec wins. When DESIGN.md and a spec disagree about a platform mechanic, the spec wins. When they disagree about product scope or which phase a behavior belongs to, DESIGN.md wins. They were aligned on 2026-12-21.

## Vita Core platform-first rule

Do not implement module-specific infrastructure when an equivalent Vita Core capability is intended to exist. Before implementing any module functionality, identify the Vita Core services and contracts it should use. If a required capability does not exist, determine whether it belongs in Vita Core or the module itself. Platform-level capabilities must be implemented as reusable infrastructure before modules depend on them. Do not create temporary, module-specific implementations of platform services that will require migration later. Do not bypass established contracts for convenience. All modules must remain compatible with the shared platform architecture.

## Phase 1 decisions

- **Clients:** Phase 1 is web + PWA. Flutter is deferred and is not part of Phase 1. Do not create `/apps/mobile`.
- **Household:** The database is multi-household ready. Instance-wide tables (USDA nutrition data, `InstanceSetting`, `InstanceModule`) have no `householdId`. Household-scoped tables (recipes, pantry, meal plans, shopping lists, the household `Food` catalog) carry a required `householdId`, and API queries scope them by the signed-in user's active household. Personal tables (food logs) carry `userId` and are visible to that household in Phase 1. `WorkspaceState` is per user. Phase 1 UI stays single-household: first-run setup creates one default household, new members join it, and a household switcher, invites, and cross-household sharing stay later work. `User.role` is the instance role (instance settings and modules). `HouseholdMember.role` is the role inside one household.
- **Auth:** Password login is built into Vita (admin and member roles). Sessions are rows in PostgreSQL. The browser gets an httpOnly cookie signed with `SESSION_SECRET`. `User.role` is the instance role and is what module administration checks. `HouseholdMember.role` is the role in the active household stored on the session. SuperTokens is optional and is not required. 2FA is optional later; login factors are the extension point.
- **Nutrition:** USDA FoodData Central is the first nutrition source. Import it into PostgreSQL from the bulk download. Do not call USDA, or any nutrition API, at runtime. Custom foods are allowed. Imports use three layers: staging in the source’s own shape, one plain-code translator per source, and Vita’s own food tables (DESIGN.md section 7.1). Recipes, the pantry, and the food log read those tables. Do not build a general-purpose mapping engine or a configuration language for translations. Backend nutrition issues #21–#24 and #52 may start after Wave 1 in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- **Units:** All units are supported, with a default system (imperial or metric) and overrides at module and recipe level. There is no per-user unit preference in Phase 1.
- **Permissions:** Build Vita Core `AuthorizationService` and the Permission contract in Phase 1 (Wave 2). Every module, command, widget, API route, search provider, and background job declares permissions and calls that service. Phase 1's Kitchen policy is open: an active member of the active household is allowed the declared actions of enabled modules. The Phase 1 exception is per-item shopping visibility: `HOUSEHOLD` (default), `PRIVATE` (creator only), or `SELECTED_USERS` (a join table of household members), enforced on every shopping read, write, and check-off (DESIGN.md sections 3.4, 6, and 12.1). Phase 2 adds granular admin RBAC (per-user module access, grant and deny), audit logging, and food-log privacy. Phase 3 adds Locked and Hidden. Do not add a second permission system inside a module. Until `AuthorizationService` exists in code, implement that Core service instead of a module-local checker.
- **Disabled, locked, and hidden:** These are different. **Disabled** is admin-controlled: the module is not available for the whole household (Phase 1 `InstanceModule.enabled`) or, in Phase 2, for specific people. **Locked** is that user's privacy setting (Phase 3): their PIN or password is required to open the module, including on an already unlocked device. **Hidden** is that user's privacy setting (Phase 3): the module is not shown in main nav, the app drawer, the switcher, or default lists, and is reached only through a tucked-away private area. Hidden can be combined with Locked. Do not build Locked or Hidden in Phase 1. Do not treat a user's hidden module as disabled for the household.
- **Editing:** Everyone in the household can edit and delete shared items they are allowed to see, including other members’ food log entries. A shopping item set to `PRIVATE` or `SELECTED_USERS` is editable only by the members that visibility allows (DESIGN.md 3.4).
- **Shopping → pantry:** Bought shopping items are added to the pantry by default via the versioned event `shopping.item.purchased`. Shopping does not import Pantry or write pantry tables. A household setting toggles restock off. The default is on. A shopper can skip one item.
- **Workspace:** Core stores `WorkspaceState` per user (open tabs, filters, selected records, scroll and view). Short-lived non-sensitive unsaved form drafts may use `sessionStorage`. Never `localStorage`.
- **Files:** Uploads and photos go through the Core `FileAsset` service. Modules do not build their own upload stack.
- **Build order:** Kitchen UI issues #20, #28–#39, and #74 wait until Vita Core Waves 0–4 land. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- **Later ideas:** Voting and ratings are optional later ideas, not Phase 1 work.

## Core Principles

- User owns and controls all data.
- Scope data for multiple households now. Keep Phase 1 UI on one default household. Do not add a household switcher, invites, or cross-household privacy UI in Phase 1.
- Modules access shared data through a clear service layer (no data silos). Bought shopping items restock the pantry by default through `shopping.item.purchased`.
- Phase 1 calls `AuthorizationService` with an open household-member policy and enforces shopping-item visibility. Phase 1 does not add food-log privacy columns, grant screens, or Locked / Hidden UI. Phase 2 adds granular admin RBAC, audit logging, and food-log privacy. Phase 3 adds Locked and Hidden.
- Self-hosted first. No required cloud account or external service.
- Kitchen features must remain useful even if every health module is disabled.

## Tech Stack

- Backend: NestJS + TypeScript + Prisma 7
- Database: PostgreSQL (single source of truth; household-scoped rows carry `householdId`). Schema folder: `apps/api/prisma/schema/` with `core.prisma` and one file per module, one Core migration runner, and the ownership lint.
- Cache / Jobs: Redis + BullMQ
- Auth: built-in password login (SuperTokens optional, not required; 2FA optional later)
- Web: Next.js (App Router) + Tailwind 4, including a PWA in Phase 1. Stone/sand tokens, light / dark / system theme, Lucide icons.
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
- `/packages/` — shared packages (contracts, core, ui, types, units, individual modules)
- `/docs` — design documents and guides
- `/.cursor/skills/` — repo-level Grok Build skills
- Root: docker-compose.yml, README.md, AGENTS.md, DESIGN.md

## Architecture Rules

- All modules go through a shared service / repository layer to access data. Modules do not call each other directly. Shared catalog, locations, recipes, shopping, and files have the owners in [docs/DATA_MODEL.md](docs/DATA_MODEL.md).
- Modules register declaratively. A new `InstanceModule` row uses the manifest `defaultEnabled`. Do not add a module-id list inside Core. An existing row wins on restart.
- Every module boundary declares permissions and calls `AuthorizationService`. Phase 1 policy is the open household-member default, plus shopping visibility. See [docs/MODULES.md](docs/MODULES.md).
- Feature flags control which modules are enabled for the household. Disabled, Locked, and Hidden are not the same flag.
- Prefer extending shared entities over creating private data stores.
- Design new modules so they could later be extracted as plugins.
- Instance-wide tables have no `householdId`. Household-scoped tables carry a required `householdId` and are queried for the signed-in user's active household. Personal tables such as food log entries carry `userId` and are visible to that household in Phase 1. Do not scope shared kitchen records by user. Shopping list rows stay household-scoped; Phase 1 also filters them by per-item visibility (`HOUSEHOLD`, `PRIVATE`, or `SELECTED_USERS`) on every read, write, and check-off.
- A module may change only its own `prisma/schema/<moduleId>.prisma`. Core owns `core.prisma` and the single migration runner. Modules do not write each other's tables.
- Bought shopping items publish `shopping.item.purchased`. Households can turn restock off. The default is on.

## Coding Rules

- Write clear, readable TypeScript with explicit types.
- Prefer small functions and explicit error handling.
- Never silently fail.
- Comments only when the “why” is non-obvious.
- No telemetry, analytics, or external calls by default.
- No hardcoded secrets.

## Privacy & Permissions

- Phase 1 builds `AuthorizationService` and calls it from every module, command, widget, API route, search provider, and background job. The Phase 1 policy allows active household members to use enabled kitchen modules. Shopping items the member cannot see are excluded.
- Phase 1 does not add grant/deny screens, per-user module admin, audit logging, food-log privacy columns, Locked modules, or Hidden modules.
- Phase 2 adds granular admin RBAC, audit logging of sensitive actions, and privacy options for the food log. Per-person admin disable is this phase.
- Phase 3 adds Locked modules (that user's PIN or password) and Hidden modules (tucked away, combinable with Locked).
- Once those controls exist, do not bypass them.

## Testing

- Unit tests for core business logic (nutrition calculations, unit conversion, shopping list generation, stock deduction, and `AuthorizationService`, including the Phase 1 open policy and shopping visibility).
- Prefer tests that can run inside Docker.
- New features should include basic tests when practical. Use the `vita-testing` skill.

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
- Do not skip `AuthorizationService` at a module boundary, and do not add a module-local permission system. Do not add Phase 2 grant screens, food-log privacy, or Phase 3 locks in Phase 1. Do not bypass shopping visibility.
- Do not add Flutter or create `/apps/mobile` in Phase 1.
- Do not require SuperTokens for login.
- Do not add voting or ratings in Phase 1.
- Do not add a household switcher, invites, or cross-household sharing UI in Phase 1. Do not omit `householdId` on household-scoped tables.
- Do not store drafts or workspace state in `localStorage`.
- Do not implement module-specific infrastructure when a Vita Core capability is the intended home for it.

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
