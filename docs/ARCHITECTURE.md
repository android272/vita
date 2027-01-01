# Vita Architecture

> **Status:** Accepted platform specification, reconciled with the repository on 2026-12-21 and with the locked Core v2 decisions on 2026-12-25.
> **Audience:** Vita maintainers and Grok Build.
> **Product vision and phase scope:** [DESIGN.md](../DESIGN.md). This document owns platform mechanics. [core-foundation.md](core-foundation.md) indexes the Core Foundation documents. [DATA_MODEL.md](DATA_MODEL.md), [MODULES.md](MODULES.md), [UX.md](UX.md), [UI.md](UI.md), and [COMPONENTS.md](COMPONENTS.md) own their slices of the same decisions.

Normative words: **MUST**, **MUST NOT**, **SHOULD**, and **MAY**.

## 1. Product and architectural goals

Vita is a self-hosted kitchen and health platform: one product made of modules that stay independently useful. Kitchen modules stay useful when every health module is off.

The architecture MUST:

- Put reusable platform capabilities in Vita Core before a module builds its own copy.
- Let a new module integrate through the nine contracts in [MODULES.md](MODULES.md) without a bespoke Core change for ordinary module work.
- Keep cross-module workflows on exported services and versioned events.
- Check identity, household, and permissions on APIs, commands, widgets, search, events, and jobs.
- Ship as a web app and installable PWA. Flutter is deferred. Do not create `/apps/mobile`.
- Stay a modular monolith on the stack already in this repository.

## 2. What the repository does today

Read this before assuming a registry already exists.

| Area        | On `main` today                                                                                                                                                                                                                                | Target                                                                                                                                                       |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| API         | NestJS in `apps/api`. Sessions in PostgreSQL. httpOnly cookie. `AuthorizationService` evaluates module permissions.                                                                                                                            | Same auth. Every boundary calls `AuthorizationService`.                                                                                                      |
| Web         | Next.js App Router in `apps/web`. Global shell: Home, drawer, switcher, search, and Settings for admins. Phone bar has at most five destinations.                                                                                              | Same client.                                                                                                                                                 |
| Data        | Prisma 7 schema folder `apps/api/prisma/schema/` with `core.prisma`. Models: `User`, `Household`, `HouseholdMember`, `Session`, `InstanceSetting`, `InstanceModule`, `UserDataRecord`. One migration history and the ownership lint.           | Module tables in `<moduleId>.prisma`. See [DATA_MODEL.md](DATA_MODEL.md).                                                                                    |
| Modules     | `module.json` under `apps/api/modules/<id>/` and `packages/<id>/`. Manifest v2 is in [MODULES.md](MODULES.md). Omitted v2 fields use the documented defaults. Types live in `@vita/contracts`.                                                 | Registries that bind the nine contracts.                                                                                                                     |
| Enablement  | `InstanceModule.enabled`. A missing row is inserted from the manifest `defaultEnabled`. Kitchen manifests set `true`. `sample` sets `false`. An existing row is left as stored.                                                                | Same.                                                                                                                                                        |
| Permissions | `AuthorizationService` with Core v2 policy. Kitchen call sites that omit record ownership keep the household collaborative default. `GET /modules` still only lists permission ids. `@RequireModule` and `AdminGuard` keep their status codes. | Every boundary calls `AuthorizationService`. Ownership, sharing, access profiles, and delegated management are evaluated from the database on every request. |
| Jobs        | BullMQ on Redis, in the API process. Example queue, plus the `events` queue for versioned event delivery.                                                                                                                                      | Module jobs register with the Core runner and re-check auth.                                                                                                 |
| UI          | `@vita/ui` shell, drawer, switcher, palette, and widget frame. Tailwind 4 stone/sand tokens. Lucide icons.                                                                                                                                     | Theme control stays the `core.theme` setting. See [UI.md](UI.md).                                                                                            |

The household `Food` catalog, recipes, pantry, meal planning, shopping, and the food log (`FoodLogEntry` in `food-log.prisma`) are in the schema.

`UserDataRecord` is a repository test fixture. Do not store product data there.

## 3. Layers

### 3.1 Vita Core

Core owns mechanisms. It stays domain-neutral except for the shared household services named in [DATA_MODEL.md](DATA_MODEL.md).

- User identity, separate from authentication credentials and sessions.
- Active household on the session.
- `AuthorizationService` and the Permission contract. Core v2 adds ownership, sharing, access profiles, and delegated management on this service. Internal `<module>:read` / `<module>:write` primitives remain.
- Module discovery, registration, enablement, and lifecycle.
- Application shell, navigation, and `WorkspaceState`.
- Command, widget, and search registries.
- Settings at instance, household, module, and user scope.
- Versioned events and the BullMQ job runner.
- Shared API errors, validation, and request ids.
- One Prisma migration runner.
- `FileAsset` for uploads and photos.
- Mandatory audit logging. The access-history interface may be hidden; logging cannot be disabled.
- Record-level sensitivity (Standard and Sensitive). Field-level sensitivity is later.
- Privacy notifications. Delivery re-authorizes every notification and keeps discreet previews free of private or Sensitive content.

### 3.2 Modules

A module owns its domain rules, its `prisma/schema/<moduleId>.prisma` file, its screens, and the capabilities it registers.

A module MUST NOT implement global authentication, authorization, the app drawer, command discovery, widget placement, search ranking, file upload, or workspace storage.

### 3.3 Shared domain services

Shared facts have one owner. Modules call that owner's service. They do not copy the table.

| Shared fact                                                               | Owner                 |
| ------------------------------------------------------------------------- | --------------------- |
| Household `Food` catalog, including custom items and category/domain tags | Catalog service       |
| Storage locations (`parentId`) and stock                                  | Pantry service        |
| `Recipe` rows (`moduleId`, default `recipes`)                             | Recipe service        |
| Shopping items (`sourceModule`, Phase 1 visibility)                       | Shopping service      |
| Uploads and photos                                                        | Core `FileAsset`      |
| Open tabs, filters, selection, scroll                                     | Core `WorkspaceState` |

Details and the no-cross-write rule are in [DATA_MODEL.md](DATA_MODEL.md).

## 4. Principles

1. **Contract first.** A module does not depend on a platform integration until the contract documents inputs, outputs, errors, permissions, and versioning.
2. **Core owns mechanisms.** Core dispatches "Add ingredient". Recipes defines what that command does.
3. **No local substitutes.** If a Core capability is missing, add it to Core or record an approved exception with an owner and a removal plan. Do not ship a module-private copy that later has to be migrated. The full rule is in [AGENTS.md](../AGENTS.md).
4. **Explicit boundaries.** Cross-module work uses an exported service or a versioned event. No imports of another module's internals, and no writes to another module's tables.
5. **Checks are server-side.** Hiding a control is presentation. APIs, jobs, commands, widgets, search, and event handlers call `AuthorizationService`.
6. **Registries may precede polish.** A module may register a command before the command palette UI is finished, as long as the contract and tests exist.

## 5. Platform services

| Service                  | Core responsibility                        | Module integration                           |
| ------------------------ | ------------------------------------------ | -------------------------------------------- |
| Identity                 | Principal and active household             | Read the trusted request context             |
| Authorization            | Evaluate the Permission contract           | Declare permissions and call the service     |
| Module registry          | Discover manifests and enablement          | Ship a manifest. Do not edit a Core id list  |
| Navigation and workspace | Shell and `WorkspaceState`                 | Register routes and a workspace serializer   |
| Commands                 | Discover, authorize, dispatch              | Register definitions and handlers            |
| Widgets                  | Placement and access-aware rendering       | Register definitions and data providers      |
| Search                   | Match and rank across providers            | Register providers that pre-filter           |
| Settings                 | Resolve instance, household, module, user  | Declare keys, types, defaults                |
| Events                   | Route versioned events                     | Publish and subscribe by contract            |
| Jobs                     | BullMQ queues, retries, idempotency        | Register processors with an auth rule        |
| Files                    | `FileAsset` upload and download            | Store asset ids only                         |
| Notifications            | Re-authorize and deliver discreet previews | Declare eligible events and call the service |
| Observability            | Logs and request ids. No product telemetry | Do not log health content or secrets         |

An in-process event dispatch plus BullMQ is enough. Do not add a broker.

## 6. Declarative registration

Core discovers modules. A module does not register by editing Core.

`load-modules` reads `module.json` from `apps/api/modules/<id>/` and from `packages/<id>/`. The folder name matches `id`. An invalid manifest, an unsupported `platformVersion`, or a duplicate id stops startup. A package without `module.json` is a library and is skipped. Unknown manifest fields are rejected.

The manifest declares `defaultEnabled`. Core copies that default only when `InstanceModule` has no row yet. A restart does not turn a module back on or off. Core MUST NOT keep a hardcoded module-id list. Kitchen manifests set `defaultEnabled: true`. `sample` and later optional modules set `false`. Adding a module is a new folder and manifest.

Handlers are code next to the manifest, keyed by the ids the manifest lists. Command, widget, and search registries bind those handlers at startup. A declaration without a handler, or a handler without a declaration, stops startup. Registration is idempotent. A failed manifest load or a failed handler bind stops startup rather than keeping a partial catalog.

Build-time discovery stays. Do not load arbitrary packages at runtime. External plugins are Phase 5 in [DESIGN.md](../DESIGN.md).

The manifest fields and the nine contracts are in [MODULES.md](MODULES.md). The TypeScript types are `@vita/contracts`.

## 7. Disabled, locked, and hidden

These are three different states. Do not treat them as one flag.

| State        | Who sets it                  | Effect                                                                                                                                                                                                                                                                  |
| ------------ | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Disabled** | An administrator             | The module is not available. No route, nav entry, drawer row, switcher entry, search hit, command, widget, job, or data API for the people it is disabled for. Data stays.                                                                                              |
| **Locked**   | The signed-in user (Phase 3) | Device-level UI privacy on top of authorization. Opening the module requires that user's PIN or password, including on a device that is already unlocked.                                                                                                               |
| **Hidden**   | The signed-in user (Phase 3) | Device-level UI privacy on top of authorization. The module is not shown in main nav, the app drawer, the switcher, or default lists. The user opens it only from a tucked-away private area. It can also be Locked. Discreet notifications never name a Hidden module. |

**Disabled** is availability. Phase 1's switch is instance-wide `InstanceModule.enabled`, which covers the single Phase 1 household. Later per-person availability, if it is added, stays distinct from Locked and Hidden. Household `ADMIN` role scope is still open.

**Locked** and **Hidden** are that user's device-level UI privacy, layered on top of authorization. They do not change what other household members see. They do not grant access `AuthorizationService` would deny. Until the user unlocks a locked module, and while a module is hidden, that user's widgets, search, commands, and summaries omit its records. Another member who has not hidden or locked it is unaffected. Discreet notifications never name a Hidden module.

Phase 3 is when Locked and Hidden behavior is built. Phase 1 already stores them apart from Disabled: `InstanceModule.enabled` is Disabled, and `UserModulePrivacy.locked` and `UserModulePrivacy.hidden` belong to that user. The distinction is normative so Phase 1 enablement is not implemented as a privacy lock.

Behavior for the shell is in [UX.md](UX.md).

## 8. Navigation and workspace

Three layers, specified in [UX.md](UX.md):

1. Global shell: home, app drawer, switcher, search, settings.
2. Module navigation: that module's destinations.
3. Contextual actions on the current record.

**Workspace.** Core stores `WorkspaceState` per user and module: open tabs, filters, selected records, and scroll or view state. Restoring a workspace re-checks authorization. Saved state is not a grant.

**Drafts.** Short-lived, non-sensitive unsaved form text MAY live in `sessionStorage`. It MUST NOT live in `localStorage`. Credentials, tokens, food-log notes, symptoms, and private shopping content stay in memory or in an authorized server record. See [MODULES.md](MODULES.md) and [DATA_MODEL.md](DATA_MODEL.md).

One workspace per user per module is the first shape. The stored key is `(userId, moduleId, workspaceKey)` with `workspaceKey` `default`, so a later named workspace does not need a new store. `GET` and `PUT /workspace/:moduleId` read and write that default workspace for the signed-in user.

## 9. Commands, widgets, search, and events

Contracts are in [MODULES.md](MODULES.md). Summary:

- **Commands.** Core matches and dispatches. The handler checks permission and context. Fuzzy match never runs a destructive command by itself.
- **Widgets.** Data providers use the same auth as the underlying records. A disabled, locked, or hidden module contributes nothing to that user's dashboard.
- **Search.** Providers drop inaccessible rows before Core ranks them. Search is not a side channel.
- **Events.** Name, version, producer, and a small payload. Subscribers load current rows through the owner's service and check auth again. `shopping.item.purchased` is how a bought item restocks the pantry. Shopping does not call Pantry. Households can turn that restock off. Default is on.

## 10. Authorization

`AuthorizationService` is Phase 1 platform work (Wave 2), not a Phase 2 feature.

Every module, command, widget, API route, search provider, and background job declares the permission it needs and calls the service. Call sites do not special-case "Phase 1 skips checks".

**Phase 1 policy** (`OpenHouseholdPolicy`):

- No session: deny.
- Module disabled for this principal: deny.
- Caller is not an active member of the active household: deny.
- Resource is a shopping item the caller cannot see (`HOUSEHOLD`, `PRIVATE`, `SELECTED_USERS`): deny. The shopping service is the authority for that rule.
- Otherwise, a permission declared by an enabled module is allowed for that household member.

**Core v2** evaluates Personal and Household ownership, sharing, access profiles, and delegated management behind `AuthorizationService`. Kitchen modules that have not adopted record ownership keep the collaborative household default, plus shopping visibility. A personal record is denied to household members without an explicit share or management grant. Unauthorized record reads return 404. Grants are loaded from PostgreSQL on every request. Permission, sharing, and management changes are audited in the same transaction. Server admins get no automatic personal-data access and cannot grant it. Internal `<module>:read` / `<module>:write` primitives remain beneath user-facing profiles. Food Log becomes Personal by default when that module adopts Core v2. The Food Log migration choice for existing household-visible entries is still open.

**Phase 3** adds Locked and Hidden as device-level UI privacy on top of authorization. Those checks are additional. They are not the first time a permission is evaluated.

The service is `AuthorizationService` in the API. `CoreV2AuthorizationPolicy` is the decision bound to `AUTHORIZATION_POLICY`. `OpenHouseholdPolicy` still runs the Phase 1 household, enablement, and shopping checks first. `ShoppingItemVisibility` is the shopping-item hook. HTTP handlers call `authorizeHandler` and keep `@RequireModule` as the enablement gate. Commands, widgets, search providers, event subscribers, jobs, and file downloads call the helpers on the same service. How those calls look is in [MODULES.md](MODULES.md) section 8.

Food-log privacy columns wait for Core v2. Do not add them in Phase 1.

## 11. API conventions

Module HTTP follows the patterns already in the API:

- Session cookie and active household from the server, never a client-supplied household id.
- `401` when authentication is required and missing. `403` when the instance admin guard rejects a member. `404` when a disabled module's `@RequireModule` route is called, with `Module <id> is disabled.`
- Stable UUID ids. Pagination and errors stay explicit. Do not swallow failures.
- Shared HTTP types live in `@vita/types`. Module contracts live in `@vita/contracts`. The HTTP client is hand-written in `@vita/core` (`createApiClient`). The API does not publish OpenAPI.

Cross-module mutations go through the owning service. A Meal Plan that stores a recipe id does not make that recipe readable to everyone who can see the plan.

## 12. Persistence

Normative schema layout, ownership, and migrations: [DATA_MODEL.md](DATA_MODEL.md).

Prisma 7.10.1 is the ORM. `apps/api/prisma.config.ts` points `schema` at `apps/api/prisma/schema/` (`core.prisma` and one `<moduleId>.prisma` per module that owns tables). There is one `prisma/migrations` history. The ownership lint stops a module from editing another owner's models. Do not add a second migration runner.

## 13. Infrastructure

Taken from the repository. Do not swap it for a guessed stack.

| Piece   | In the repo                                                                                  |
| ------- | -------------------------------------------------------------------------------------------- |
| Runtime | Node.js 22, pnpm 10.33.4, Turborepo                                                          |
| API     | NestJS 12, TypeScript, Prisma 7.10.1, PostgreSQL                                             |
| Jobs    | BullMQ 6 and Redis (`maxmemory-policy noeviction`)                                           |
| Web     | Next.js 16, React 19, Tailwind CSS 4                                                         |
| Auth    | Argon2id password hash, server session, `SESSION_SECRET` cookie. SuperTokens is not required |
| Deploy  | Docker Compose. GHCR images `ghcr.io/android272/vita-api` and `ghcr.io/android272/vita-web`  |
| Ports   | Web 3000, API 3001                                                                           |

Secrets stay in the environment. No telemetry. `GET /health` checks PostgreSQL and Redis and redacts connection URLs. Operational detail is in [jobs.md](jobs.md), [auth.md](auth.md), and [production.md](production.md).

## 14. Versioning

Version these independently:

- Platform contract version on the manifest (`platformVersion`).
- Module `version` (`major.minor.patch`).
- Event payload version (integer).
- `WorkspaceState.schemaVersion` and widget config version.

During pre-release, breaking changes do not need a data-preserving migration path; a fresh database must set up cleanly ([Pre-release policy](../AGENTS.md#pre-release-policy)). Persisted workspace JSON that fails validation is discarded, not trusted.

## 15. Testing

Core test support SHOULD cover manifest validation, `AuthorizationService` (including the open policy and shopping visibility), tenant isolation, workspace restore, command dispatch, widget filtering, search filtering, event schema and idempotency, and migrations.

A module tests its domain logic against mocked Core ports and, where it touches the database, against the Docker-backed test database. See the `vita-testing` skill.

## 16. Build waves

Waves order Vita Core. They do not move product phases in [DESIGN.md](../DESIGN.md). Core v2 is the identity, ownership, authorization, audit, and privacy evolution indexed in [core-foundation.md](core-foundation.md). Phase 3 is still Locked and Hidden, layered on authorization.

| Wave | Lands                                                                                                                                               | Unblocks                                                      |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| 0    | This specification, aligned with DESIGN.md and the code                                                                                             | Implementation against one contract                           |
| 1    | `@vita/contracts`: manifest v2 and the nine system types. Declarative `defaultEnabled`.                                                             | Nutrition and USDA backend issues #21, #22, #23, #24, and #52 |
| 2    | `AuthorizationService` with the open household policy and shopping visibility. The Prisma schema folder and ownership lint are already in the repo. | Further platform work on a real check                         |
| 3    | Registries for workspace, commands, widgets, search, four-tier settings, events (`shopping.item.purchased`), jobs, and `FileAsset` (#25)            | Modules that need those services                              |
| 4    | A reference module that uses all nine systems, plus shell integration, without a Core special case                                                  | Kitchen product UI                                            |

**Kitchen UI issues wait for Waves 0–4:** #20 (unit settings UI), #28 through #39 (recipe, pantry, meal plan, shopping, and food log screens and the kitchen APIs those issues track), and #74 (unit choice during admin onboarding).

**After Wave 1 only**, these backend nutrition issues may proceed: #21 (food model and custom foods), #22 (USDA bulk import), #23 (food search), #24 (nutrition calculation), and #52 (staging and translation). They use the catalog ownership in [DATA_MODEL.md](DATA_MODEL.md). They do not call USDA at runtime. Put each model in the owning `.prisma` file and add the migration to the single Core history.

#25 is the Core `FileAsset` service (Wave 3), not a per-module uploader.

## 17. Decisions recorded

Recorded on 2026-12-21. Do not reopen them inside a module PR.

| Topic               | Decision                                                                                                                                                                                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tenancy             | Multi-household data. Phase 1 UI is one default household. `User.role` is the instance role. `HouseholdMember.role` is the household role.                                                                                                                   |
| Auth                | Built-in passwords and server sessions. OIDC and SuperTokens stay optional later (#61).                                                                                                                                                                      |
| Permissions         | `AuthorizationService` in Phase 1. Open household policy, plus shopping visibility. Core v2 adds ownership, sharing, access profiles, and delegated management. Internal `:read` / `:write` primitives remain. Locks in Phase 3 sit on top of authorization. |
| Module availability | Disabled, Locked, and Hidden are separate. Section 7.                                                                                                                                                                                                        |
| Schema              | Prisma 7 multi-file folder, one migration runner, ownership lint.                                                                                                                                                                                            |
| Shared rows         | Catalog, locations, recipes, shopping, and `FileAsset` have the owners in section 3.3.                                                                                                                                                                       |
| Restock             | Event `shopping.item.purchased`. Households can turn it off.                                                                                                                                                                                                 |
| Workspace           | Server `WorkspaceState`. Drafts in `sessionStorage` only.                                                                                                                                                                                                    |
| Visual system       | Stone/sand tokens, light/dark/system, Lucide.                                                                                                                                                                                                                |
| Registration        | Manifest `defaultEnabled`. No hardcoded module-id list in Core.                                                                                                                                                                                              |
| Plugins             | Build-time modules until Phase 5.                                                                                                                                                                                                                            |

Still open, and still listed in [DESIGN.md](../DESIGN.md) and [open-questions.md](open-questions.md): recipe import legality, calendar sync, export formats, backup and restore procedure, offline shopping conflict handling, guardianship versus subject-restriction precedence, household audit visibility, household `ADMIN` role scope, lifecycle retention/recovery/departure policies, and the Food Log migration choice.

## 18. Ready for production modules when

- A module registers and chooses `defaultEnabled` without a Core code change.
- Routes, commands, widgets, search, settings, events, and schema ownership use the nine contracts.
- Switching away and back restores `WorkspaceState` after a fresh auth check.
- Search and widgets omit rows the caller cannot access.
- Disabling a module keeps its data and does not break unrelated modules.
- A second module can be added from these docs and `.cursor/skills/` without copying Core.

## 19. Related documents

- [DATA_MODEL.md](DATA_MODEL.md) — ownership, Prisma layout, `FileAsset`, `WorkspaceState`.
- [MODULES.md](MODULES.md) — nine contracts and the registry that ships today.
- [UX.md](UX.md) — navigation and privacy behavior.
- [UI.md](UI.md) — tokens, theme, icons.
- [COMPONENTS.md](COMPONENTS.md) — shared interface components.
- [DESIGN.md](../DESIGN.md) — product scope and phases.
- [core-foundation.md](core-foundation.md) — Core Foundation index and locked Core v2 decisions.
- [nutrition-data.md](nutrition-data.md) — food catalog, sources, and custom foods.
- [nutrition-ingestion.md](nutrition-ingestion.md) — staging, translation, and Vita's food tables.
