# Vita Data Model and Persistence

> **Status:** Accepted data specification, reconciled with the repository on 2026-12-21.
> **Product shapes** for foods, recipes, pantry, shopping, and the food log are in [DESIGN.md](../DESIGN.md) sections 3, 7.1, and 7.2. This document owns ownership, schema layout, and access rules.
> **Column conventions** already used by the API are in [data-conventions.md](data-conventions.md). Follow them for every new table.

## 1. Goals

- One PostgreSQL database. No module-private database.
- Every table has an owner. Other modules reach it through that owner's service.
- Household isolation is explicit. A client-supplied household id is not trusted.
- Disabling a module keeps its rows.
- Widgets, search, commands, jobs, and events use the same access rules as the APIs.
- One migration history, applied by Vita Core.

Do not drop or rewrite existing tables without an approved migration. The tables below are what `apps/api/prisma/schema.prisma` contains today.

## 2. Tenancy

Decided. Do not invent a second model.

| Scope     | What lives there                                                                                  | `householdId`                                 |
| --------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Instance  | USDA staging and Vita food reference imports, `InstanceSetting`, `InstanceModule`, `User`         | No                                            |
| Household | Recipes, pantry, meal plans, shopping lists, the household `Food` catalog, storage locations      | Required                                      |
| User      | `WorkspaceState`. Food log rows also store `userId` and, in Phase 1, are visible to the household | As specified on the table                     |
| Session   | `Session.householdId` is the active household                                                     | Nullable only when the user has no membership |

`User.role` is `ADMIN` or `MEMBER` for the instance (settings and module administration). `HouseholdMember.role` is the role inside one household. They are different columns.

Phase 1 UI uses the one household created at setup. The schema still allows more households. Do not add a household switcher, invites, or cross-household sharing UI in Phase 1.

Membership in a household does not, by itself, publish another member's private shopping items. Those follow section 8.

## 3. Tables that exist today

Prisma 7.10.1. Generator output is `apps/api/src/generated/prisma`. `apps/api/prisma.config.ts` sets `schema` to `prisma/schema.prisma` and migrations to `prisma/migrations`.

| Model             | Role                                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `User`            | Login. Argon2id `passwordHash`. No `deletedAt`. Deactivate with `active`.                                                |
| `Household`       | Named household.                                                                                                         |
| `HouseholdMember` | `userId` + `householdId` unique. Household role.                                                                         |
| `Session`         | `tokenHash` (SHA-256). Raw token is only in the cookie. `revokedAt` on logout.                                           |
| `InstanceSetting` | Key and JSONB value. Unit defaults live here.                                                                            |
| `InstanceModule`  | `moduleId` unique, `enabled`, nullable unit overrides. No `deletedAt`. Disabling sets `enabled` false and keeps the row. |
| `UserDataRecord`  | Fixture for the repository helper. Not a product table.                                                                  |

Identifiers are UUID `gen_random_uuid()`. User content uses `createdAt`, `updatedAt`, and soft delete via `deletedAt`. Instance configuration does not use `deletedAt`. Details: [data-conventions.md](data-conventions.md).

## 4. Schema folder and the migration runner

**Today.** One file, `apps/api/prisma/schema.prisma`. `prisma migrate deploy` runs before the API listens. That single runner stays.

**Target (Prisma 7 multi-file schema).** `apps/api/prisma/schema/`:

```text
apps/api/prisma/schema/
  core.prisma
  recipes.prisma
  pantry.prisma
  meal-planning.prisma
  shopping.prisma
  food-log.prisma
  <moduleId>.prisma
```

`prisma.config.ts` then sets `schema` to the `prisma/schema` directory. Migrations stay in `apps/api/prisma/migrations`. Modules MUST NOT call `prisma migrate` on their own startup path. There is no per-module migration history.

### 4.1 What goes in which file

| File                | Owner       | Holds                                                                                                                              |
| ------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `core.prisma`       | Vita Core   | Generator, datasource, identity, sessions, settings, `InstanceModule`, `WorkspaceState`, `FileAsset`, the household `Food` catalog |
| `<moduleId>.prisma` | That module | Only models that module owns                                                                                                       |

`Food` is Core catalog data, not a private recipes table. Recipe rows live in `recipes.prisma` and carry `moduleId`. Pantry locations and stock live in `pantry.prisma`. Shopping items live in `shopping.prisma`. A later module such as `apothecary` does not get a second recipe, stock, or shopping table.

A Core-owned extra file (for example splitting the catalog out of `core.prisma`) is allowed only when Core owns the file. A feature module MUST NOT add a schema file for a service it does not own.

### 4.2 Ownership lint

CI MUST reject a change that:

- Edits models, fields, enums, or indexes in a `.prisma` file the change does not own.
- Lets one module's schema file declare a model that another file already owns.
- Adds a foreign key whose only purpose is to write another module's table from the consumer.
- Introduces a second Prisma schema path or a second migration directory.

Ownership is the file name: `core.prisma` is Core, `<moduleId>.prisma` is that module. Review and the lint script both apply. The lint does not exist yet. Wave 2 adds it. Until then, reviewers enforce the same rule by hand, and new product models still go through the one Core migration runner.

Wave 1 nutrition work (#21, #22, #23, #24, #52) may land before the folder split. Those models use this ownership map. When the folder arrives, move them into the owning file in the same migration history. Do not reset the database to do that.

### 4.3 Enablement versus data

`InstanceModule.enabled = false` keeps domain rows. Uninstalling code and deleting data are separate, explicit actions. A `moduleId` that disappears from the catalog is ignored and logged. The enablement row is not deleted.

## 5. Shared entities

Authoritative owners. Other modules use the exported service or a versioned event. They MUST NOT `INSERT`, `UPDATE`, or `DELETE` these tables from their own code, and they MUST NOT import another module's repository to do it.

### 5.1 Household catalog (`Food`)

Owner: the catalog service (Core). Issues #21 and #30.

- Shared by the household. Custom items (`source` `USER`) may omit nutrition.
- `category` is free-form text, not a closed enum.
- Category and domain tags (`food` / `edible`, `apothecary`, `cleaning`, `brewing`, `supplement`, and later tags) live with the catalog. Phase 1 rows default to edible. Kitchen cookbook, pantry, and food log default to edible items. An explicit filter includes other tags.
- USDA rows arrive through staging and a USDA translator ([DESIGN.md](../DESIGN.md) section 7.1). The running app does not call USDA. Issue #52 is the pipeline. Issue #22 is the bulk load into staging, then translation into these tables.
- Recipes, pantry, and the food log read this catalog. They do not read staging.

### 5.2 Storage locations and stock

Owner: the pantry service. Issues #30 and #31.

- `PantryLocation`: household name, sort order, optional `parentId`.
- A location MUST NOT be its own parent. A cycle is rejected with a clear error.
- Seeded names (pantry, fridge, freezer) can be renamed.
- The same catalog item MAY have stock in more than one location. The household total is the sum. Deleting a location that still has stock or children does not silently delete that stock.
- Stock deduction is one service. It takes the recipe `moduleId`. When stock spans locations it deducts in a deterministic order and reports the locations. Phase 1 calls it for `recipes`. Later formula modules call the same service.

### 5.3 Recipe and formula engine

Owner: the recipe service. Issues #26 and #40.

- `Recipe.moduleId` is required, default `recipes`, indexed with `householdId`.
- Kitchen list, search, get, create, update, and delete use `householdId` and `moduleId = recipes`.
- Meal planning reads `moduleId = recipes` only.
- `apothecary`, `cleaning`, and `brewery` call the same service with their own `moduleId`. They do not add recipe tables.
- Module-specific fields wait for extension tables. Kitchen recipe tables do not gain those columns.
- Photos go through `FileAsset` (section 7), not a recipes-only upload stack.

### 5.4 Shopping list

Owner: the shopping service. Issues #34, #35, #36, and #37.

- Any module adds items through this service. Phase 1 callers are meal planning, pantry low stock, and manual entry.
- `source` is `MANUAL` or `MEAL_PLAN`. `sourceModule` is the registry module id. Manual adds use `shopping`. Meal-plan generation uses `meal-planning`.
- Visibility is `HOUSEHOLD` (default), `PRIVATE` (creator only), or `SELECTED_USERS` (creator plus household members in a join table such as `ShoppingItemVisibleUser`). Enforced on every read, write, and check-off. An item the caller cannot see is not found.
- Store and category are optional. The household remembers a default store per item, then per category.
- Generated lines use `visibility = HOUSEHOLD`. Regeneration does not duplicate the same range and does not reveal items the caller cannot see.

**Restock.** Checking an item off as bought publishes `shopping.item.purchased` version 1. Payload fields: `eventId`, `householdId`, `actorUserId`, `shoppingItemId`, `foodId` (nullable), `name`, `quantity`, `unit`, `locationId` (nullable), `sourceModule`, `restockRequested`.

`restockRequested` is true only when the household restock setting is on and the shopper did not skip that item. The setting is household scope, key `shopping.restockPantry`, default true. Phase 1 may store it in `InstanceSetting` until the household settings table exists. The contract scope is still household, so a later second household does not share one switch.

Pantry subscribes, checks the payload, and adds stock in one location: the shopper's choice, else the item's preferred or most recently used location, else the default location. Stock in other locations stays. The handler is idempotent on `eventId`. Shopping MUST NOT import the pantry module or write pantry tables. Issue #36.

### 5.5 Food log

Owner: the food log module. Rows carry `userId` and `householdId`. Phase 1 shows every entry to the household, and any member may edit or delete any entry they can see. Do not add food-log privacy columns in Phase 1. Those choices are Phase 2. Photos use `FileAsset`.

### 5.6 Historical snapshots

A food log line MAY copy the name and quantity from the moment it was logged. That copy is a snapshot, not a second `Food` row. Say so on the model. The catalog remains the authority for the item.

## 6. Identifiers and relationships

- Primary keys are UUIDs from PostgreSQL. Do not use display names as ids.
- State `onDelete`: restrict, cascade, or set null. Deleting a household member does not cascade-delete content that should keep a `createdById`.
- A foreign key across module boundaries stores a stable id. Reading the target still goes through the owner's service and a permission check. Holding a recipe id on a meal plan does not grant recipe access.

## 7. FileAsset

Owner: Vita Core. Issue #25.

Modules MUST NOT build their own upload stack, object storage client, or photo table of bytes.

The service provides create-upload, complete, authorize-download, and delete. A row holds:

- UUID id.
- Owner scope: `householdId` and, when the file is personal, `userId`.
- Storage key on the self-hosted volume. No required cloud bucket.
- MIME type, byte size, checksum.
- `createdById`, timestamps, `deletedAt` for user content.

Domain rows store the asset id. A URL or id is not authorization. Download checks `AuthorizationService` and the asset scope. Bytes do not go in domain tables.

Backup of the volume is part of the still-open backup procedure in [DESIGN.md](../DESIGN.md). The service interface does not wait on that procedure.

## 8. Authorization and shopping visibility

`AuthorizationService` runs in the API, including inside repositories' callers. The database does not replace it. Row-level security is not used unless a later decision adds it.

Every query:

- Takes the user and active household from the server session.
- Rejects a mismatched household id from the client.
- Checks the declared permission.
- For `shopping-item`, delegates visibility to the shopping service.

Phase 1 policy: an active member of the active household is allowed permissions declared by enabled kitchen modules, except shopping items their visibility excludes. Phase 2 swaps in grant and deny without new call sites. Tests MUST cover another user and another household.

Disabled modules are not queried for principals they are disabled for. Hidden and Locked are per-user privacy (Phase 3) and filter that user's widgets, search, and commands. They are not columns that delete or hide rows from other members. See [ARCHITECTURE.md](ARCHITECTURE.md).

## 9. Settings and WorkspaceState

Settings scopes, highest precedence first for non-security values:

1. User
2. Module
3. Household
4. Instance

A user value MUST NOT override an authorization rule. Phase 1 has no per-user unit preference. Unit defaults are instance keys (`volumeUnitSystem`, `weightUnitSystem`, `lengthUnitSystem`) with nullable overrides on `InstanceModule`. That is the instance tier plus the module tier, already shipped.

`WorkspaceState` is Core, one row per (`userId`, `moduleId`):

- `schemaVersion`
- JSON for open tabs, filters, selected record ids, and scroll or view state
- `updatedAt`

It is not a health record. Do not put credentials, tokens, food-log notes, symptoms, or private shopping bodies in it. Invalid or unauthorized JSON is discarded on read. The client re-checks access before rendering.

Unsaved form drafts are not this table. Non-sensitive drafts MAY use browser `sessionStorage` under `vita.draft.<moduleId>.<draftId>`. They MUST NOT use `localStorage`. Sensitive fields stay in memory or in an authorized server write. `sessionStorage` ends with the browser session, which is what shared devices need.

## 10. Events and jobs

Events carry ids and the fields listed on the contract. They do not carry a full private record. A subscriber loads current data through the owner's service.

Jobs record the principal or an explicit system identity, the household, the operation, and an idempotency key. Permission at enqueue time is checked again at run time unless the job's contract says it runs as a named system policy. BullMQ and Redis are the runner ([jobs.md](jobs.md)). Redis is not the source of truth.

Search indexes and widget caches drop rows when access is revoked. A stale cache MUST NOT keep showing them.

## 11. Deletion and retention

- User content: soft delete (`deletedAt`).
- Accounts: `active = false`. The row stays.
- Module disable: keep rows.
- Location delete: do not cascade-delete stock silently.
- Reference imports (USDA): no `deletedAt`. Replace them by re-running that source's translator.

Do not invent a single retention period for health data. Export formats are still open.

## 12. Indexing

Index the columns queries actually filter: `householdId`, `moduleId`, foreign keys, `deletedAt`, and visibility. Add indexes with the migration that adds the query, not ahead of it.

## 13. Ready when

- New tables name an owner and a scope.
- Schema files match section 4, or the pre-split exception for Wave 1 nutrition work is explicit in the PR.
- Cross-module access is a service or event, covered by a test that a foreign module does not write the table.
- Shopping visibility and household isolation have tests.
- Disabling a module does not delete rows.
