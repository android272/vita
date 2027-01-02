# Vita Data Model and Persistence

> **Status:** Accepted data specification, reconciled with the repository on 2026-12-21 and with the locked Core v2 decisions on 2026-12-25. Core Foundation index: [core-foundation.md](core-foundation.md).
> **Product shapes** for foods, recipes, pantry, shopping, and the food log are in [DESIGN.md](../DESIGN.md) sections 3, 7.1, and 7.2. This document owns ownership, schema layout, and access rules.
> **Column conventions** already used by the API are in [data-conventions.md](data-conventions.md). Follow them for every new table.

## 1. Goals

- One PostgreSQL database. No module-private database.
- Every table has an owner. Other modules reach it through that owner's service.
- Household isolation is explicit. A client-supplied household id is not trusted.
- Disabling a module keeps its rows.
- Widgets, search, commands, jobs, and events use the same access rules as the APIs.
- One migration history, applied by Vita Core.

Drop or rewrite existing tables through the single migration history as needed under the [Pre-release policy](../AGENTS.md#pre-release-policy). The tables below are what the Core schema files contain today.

## 2. Tenancy

Decided. Do not invent a second model.

| Scope     | What lives there                                                                                                                                                                                                                                           | `householdId`                                 |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Instance  | Nutrition staging and Vita food reference imports, Core reference-data tables (`DataSource`, `ReferenceImport`, imported `ReferenceEntity` rows, and their provenance), `InstanceSetting`, `InstanceModule`, `ModuleSetting`, `User`                       | No                                            |
| Household | Recipes, pantry, meal plans, shopping lists, the household `Food` catalog, `HouseholdSetting`, storage locations                                                                                                                                           | Required                                      |
| User      | `UserSetting`, `UserModulePrivacy`, `WorkspaceState`, `Notification`. Food log rows also store `userId` and, in Phase 1, are visible to the household. Core v2 makes Food Log Personal by default; the migration choice for existing entries is still open | As specified on the table                     |
| Session   | `Session.householdId` is the active household                                                                                                                                                                                                              | Nullable only when the user has no membership |

`User.role` is `ADMIN` or `MEMBER` for the instance (settings and module administration). `HouseholdMember.role` is the role inside one household. They are different columns. Household `ADMIN` role scope is still open. Server administration does not grant personal-data access.

Phase 1 UI uses the one household created at setup. The schema still allows more households. Do not add a household switcher, invites, or cross-household sharing UI in Phase 1.

Membership in a household does not, by itself, publish another member's private shopping items. Those follow section 8.

## 3. Tables that exist today

Prisma 7.10.1. Generator output is `apps/api/src/generated/prisma`. `apps/api/prisma.config.ts` sets `schema` to the folder `prisma/schema` and migrations to `prisma/migrations`.

| Model                     | Role                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `User`                    | User identity. Optional login. `accountState` plus `active`. Deprecated nullable `passwordHash`. Credentials live on `AuthCredential`. No `deletedAt`. Deactivate with `active` until lifecycle states land.                                                                                                                                                                                                                                                                                                                                            |
| `AuthCredential`          | Password (and later factors) for one User. Separate from identity so a non-login identity can activate login later without changing `userId`.                                                                                                                                                                                                                                                                                                                                                                                                           |
| `Household`               | Named household.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `HouseholdMember`         | `userId` + `householdId` unique. Household role.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `Session`                 | `tokenHash` (SHA-256). Raw token is only in the cookie. `revokedAt` on logout.                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `InstanceSetting`         | Key and JSONB value. Unit defaults live here. Instance-scoped declared settings use this table too.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `InstanceModule`          | `moduleId` unique, `enabled` (admin Disabled), nullable unit overrides. No `deletedAt`. Disabling sets `enabled` false and keeps the row. Locked and Hidden are not this flag.                                                                                                                                                                                                                                                                                                                                                                          |
| `HouseholdSetting`        | Household-scoped setting value. `shopping.restockPantry` lives here. No `deletedAt`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `ModuleSetting`           | Module-scoped setting value. Instance-wide, no `householdId`. Not the unit overrides.                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `UserSetting`             | User-scoped setting value for one user in one household. A user value does not grant a permission.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `UserModulePrivacy`       | That user's `locked` and `hidden` flags for one module. Not `InstanceModule.enabled`. One member's row does not change another's.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `Notification`            | Queued Core notification for one recipient. Identifiers only. Delivery re-authorizes and rebuilds preview text. Soft delete via `deletedAt`.                                                                                                                                                                                                                                                                                                                                                                                                            |
| `AuditEvent`              | Append-only Core audit row. Actor, action, resource type and id, module, household, timestamp, outcome. PostgreSQL rejects `UPDATE` and `DELETE`. No `updatedAt` or `deletedAt`. Actor ids are scalars so history survives identity cleanup.                                                                                                                                                                                                                                                                                                            |
| `AccessGrant`             | Explicit share or deny. Personal shares are controlled by the owner. `profileId` maps onto internal permission primitives. Revocation sets `revokedAt`. Live authorization ignores revoked rows.                                                                                                                                                                                                                                                                                                                                                        |
| `ManagementRelationship`  | Manager, subject, status, `grantedById`, `revokedAt`. Per-module profile grants live on `ManagementModuleGrant`. Initial managers for `IDENTITY_ONLY` users are recorded at provisioning and flagged for review at login activation.                                                                                                                                                                                                                                                                                                                    |
| `RecordPrivacyController` | Privacy controller for a household-owned record. PRIVATE records stay household-owned. Only the controller or an authorized delegate changes visibility.                                                                                                                                                                                                                                                                                                                                                                                                |
| `UserDataRecord`          | Fixture for the repository helper. Not a product table.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `Food`                    | Shared catalog item. `householdId` is set for `USER` and null for imported `USDA_FDC`, `CNF`, `OPEN_FOOD_FACTS`, and `VITA`. Soft delete is `USER` only. Optional `sourceDataset` stores the source dataset, such as USDA `foundation_food`. See [nutrition-data.md](nutrition-data.md).                                                                                                                                                                                                                                                                |
| `LinkedFood`              | Instance-wide combined catalog food. Name, description, and category come from the primary member. No `householdId`. See [nutrition-data.md](nutrition-data.md).                                                                                                                                                                                                                                                                                                                                                                                        |
| `LinkedFoodMember`        | Links one imported `Food` to one `LinkedFood`. Each food belongs to at most one linked food.                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `LinkedFoodNutrient`      | Combined nutrient amount with the supplying source and source food.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `LinkedFoodPortion`       | Combined portion with the supplying source and source food.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `Nutrient`                | Instance-wide nutrient reference (`code`, `name`, `unit`, `displayTier`, optional `parentCode`, `displayOrder`). No `householdId` and no `deletedAt`.                                                                                                                                                                                                                                                                                                                                                                                                   |
| `FoodNutrient`            | Amount of one nutrient per 100 g of a food. Optional.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `FoodPortion`             | Portion mass in grams, with optional volume so density is explicit.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `NutritionImport`         | One nutrition-source load: source, dataset version, timestamps, translation status, catalog row counts, `stagingPurgedAt`, `keepStaging`, report, and resume checkpoint fields. Instance-wide. No `deletedAt`. Staging rows are deleted after translation succeeds or fails unless the import opted to keep them. Checkpoints store phase, cursor, counts, options, and file fingerprints, not raw rows. A later bulk import also purges leftover failed staging and abandoned `LOADING` staging. See [nutrition-ingestion.md](nutrition-ingestion.md). |
| `UsdaFood`                | USDA `food.csv` cells for one import, in USDA's columns. The other `Usda*` tables are the rest of the bulk files this translator reads. Instance-wide. No `deletedAt`.                                                                                                                                                                                                                                                                                                                                                                                  |
| `SampleNote`              | Reference-module note. `householdId` required. Optional `fileAssetId` is a public id, not a Prisma relation to `FileAsset`. Household visibility, privacy controller, `sensitivity`, and soft delete.                                                                                                                                                                                                                                                                                                                                                   |
| `Recipe`                  | Shared recipe and formula row in `recipes.prisma`. Required `householdId` and `moduleId` (default `recipes`), indexed together. Optional `unitSystem` override, tags, source URL, `photoFileAssetId`, `sensitivity` (`STANDARD` or `SENSITIVE`), optional `lastCookedAt`, and soft delete. `photoFileAssetId` is a public id of a Core `FileAsset`, not a Prisma relation. `lastCookedAt` is stored on the recipe and is not derived from Meal Plan or Food Log entries. Kitchen HTTP uses `moduleId = recipes` only.                                   |
| `RecipeIngredient`        | Ordered ingredient line. `foodId` is a scalar id of a Core `Food` the household can read. There is no Prisma relation to `Food`. `subRecipeId` optionally links another recipe in the same module; the parent stores only that id, the amount, and a `batch` or `serving` unit. Quantity (decimal for math), ASCII `quantityDisplay`, `quantityFormat` (`FRACTION` or `DECIMAL`), exact `quantityNumerator` / `quantityDenominator`, and unit are stored on the line. Soft delete when the line or its recipe is replaced or removed.                   |
| `RecipeStep`              | Ordered instruction. Soft delete when the step or its recipe is replaced or removed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `RecipeIngredientHeading` | Optional ingredient group heading. `beforeIndex` is the ingredient position the heading sits in front of. Soft delete when the list or recipe is replaced or removed. Headings do not change nutrition, scaling, or shopping.                                                                                                                                                                                                                                                                                                                           |
| `RecipeStepHeading`       | Optional step group heading. `beforeIndex` is the step position the heading sits in front of. Soft delete when the list or recipe is replaced or removed.                                                                                                                                                                                                                                                                                                                                                                                               |
| `RecipeExtraTime`         | Optional named time beyond prep and cook, such as marinating or chilling. `position` is the order within the recipe. Soft delete when the list or recipe is replaced or removed. Existing recipes have none.                                                                                                                                                                                                                                                                                                                                            |
| `PantryLocation`          | Household storage location in `pantry.prisma`. Name, sort order, optional `parentId`. Seeded Pantry, Fridge, and Freezer are editable rows. Soft delete does not remove stock.                                                                                                                                                                                                                                                                                                                                                                          |
| `PantryItem`              | Household stock in one location. Optional `foodId` is a scalar id of a Core `Food` with no Prisma relation. Free-text `name` and `nameKey`, quantity, unit, optional expiry, optional low-stock threshold, and `categories` defaulting to `food`. Soft delete.                                                                                                                                                                                                                                                                                          |
| `PantryRestockEvent`      | Processed `shopping.item.purchased` or `shopping.item.unpurchased` `eventId`. Unique per event name so a redelivery cannot restock twice.                                                                                                                                                                                                                                                                                                                                                                                                               |
| `PantryRestockAddition`   | The pantry row and quantity added for one purchase event. Uncheck reverses that addition.                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `ShoppingList`            | Household shopping list in `shopping.prisma`. Name, timestamps, and soft delete.                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `ShoppingItem`            | One line on a shopping list. Optional `foodId` is a scalar Core `Food` id. Optional quantity, unit, store, and category. `source`, `sourceModule`, check state, `createdBy`, and visibility `HOUSEHOLD`, `PRIVATE`, or `SELECTED_USERS`. Soft delete.                                                                                                                                                                                                                                                                                                   |
| `ShoppingItemVisibleUser` | Join table for `SELECTED_USERS` visibility. Every `userId` must be a member of the same household.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `ShoppingStorePreference` | Learned household store by `foodId`, normalized item name, or category. Item-level preference wins over category.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `FoodLogEntry`            | One eaten item in `food-log.prisma`. Required `householdId` and `userId`, `ownershipScope` (Personal by default), `sensitivity`, `eatenAt`, optional scalar `recipeId`, `foodId`, and `photoAssetId`, optional title snapshot, servings or quantity and unit, cached `nutritionSnapshot`, `createdById`, `updatedById`, and soft delete. Existing rows follow `FoodLogAccessMigration`.                                                                                                                                                                 |
| `FoodLogAccessMigration`  | Applied policy for Food Log entries that existed before Core v2 Step 5. Default `PERSONAL`. See [food-log-migration.md](food-log-migration.md).                                                                                                                                                                                                                                                                                                                                                                                                         |
| `DataSource`              | Core registry of reference-data origins, keyed by unique string `code`. License, attribution, redistribution policy, and default priority. Instance-wide. Seeded with `USDA_FDC`, `CNF`, `OPEN_FOOD_FACTS`, `VITA`, and `USER`. No dataset is bundled.                                                                                                                                                                                                                                                                                                  |
| `ReferenceImport`         | One domain-neutral load of a `DataSource`. `sourceCode`, `domain`, `entityCounts`, `totalImportedCount`, status, staging purge, `keepStaging`, report, checkpoint, `transformationVersion`, and a license snapshot. Staging tables are not back-related. Instance-wide. `NutritionImport` stays until #262.                                                                                                                                                                                                                                             |
| `ReferenceEntity`         | Canonical plant, oil, preparation, compound, food, or later medication. String `entityKind` and `domain`. `householdId` null for imported instance-wide rows; set for custom household items, matching custom `Food`. Search trigger and trigram indexes. Soft delete is for custom rows.                                                                                                                                                                                                                                                               |
| `SourceRecord`            | Provenance for one source row, unique on `(sourceCode, sourceRecordId)`. Dataset, version, raw name, payload hash, transformation history. Survives staging purge. Does not store the raw source document.                                                                                                                                                                                                                                                                                                                                              |
| `EntityIdentifier`        | Identifier scheme and value for an entity, optional `sourceRecordId`. Indexed on `(scheme, value)`. Different sources may report the same identifier.                                                                                                                                                                                                                                                                                                                                                                                                   |
| `EntityAlias`             | Alternate name, type, optional locale and source. Trigram index.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `ClassificationScheme`    | Named taxonomy with string `code` and `domain`. Two schemes can classify the same entity differently.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `ClassificationTerm`      | Term in one scheme. Unique per scheme and code. Optional parent.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `EntityClassification`    | Entity-to-term assignment. Partial unique indexes prevent duplicates, including when `sourceRecordId` is null.                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `EntityRelationship`      | Directed typed link with optional amount range and unit. Indexed both ways. Invalid ranges are rejected. Source-local key so a re-import upserts only that source.                                                                                                                                                                                                                                                                                                                                                                                      |
| `EntityClaim`             | Source-tied assertion, including safety claims. Stays on the named entity and source record. Not inferred onto a related plant or preparation.                                                                                                                                                                                                                                                                                                                                                                                                          |
| `EntityMatch`             | Combined canonical `ReferenceEntity` for matched imported records. One match per combined entity.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `EntityMatchMember`       | Contributing `SourceRecord`. A source record belongs to at most one `confirmed` match.                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `FoodProfile`             | Nutrition extension of one `ReferenceEntity`, keyed by `entityId`. Brand, packaged flag, category, default serving. `FoodNutrient` and `FoodPortion` stay on `Food` until #263.                                                                                                                                                                                                                                                                                                                                                                         |

Identifiers are UUID `gen_random_uuid()`. User content uses `createdAt`, `updatedAt`, and soft delete via `deletedAt`. Instance configuration does not use `deletedAt`. Details: [data-conventions.md](data-conventions.md).

## 4. Schema folder and the migration runner

Schema files live in `apps/api/prisma/schema/`. `apps/api/prisma.config.ts` sets `schema` to that folder.

```text
apps/api/prisma/schema/
  core.prisma
  reference-data.prisma
  nutrition.prisma
  food-log.prisma
  meal-planning.prisma
  pantry.prisma
  recipes.prisma
  sample.prisma
  shopping.prisma
  <moduleId>.prisma
```

`prisma migrate deploy` runs before the API listens. That is the only migration runner. Migrations stay in `apps/api/prisma/migrations`. Modules do not call `prisma migrate` and do not keep a migration history of their own. Moving a model between files is a schema edit in the same migration history. Do not reset the database to do it.

### 4.1 What goes in which file

| File                    | Owner       | Holds                                                                                                                                      |
| ----------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `core.prisma`           | Vita Core   | Generator, datasource, identity, sessions, settings, `InstanceModule`, `WorkspaceState`, `FileAsset`, the current household `Food` catalog |
| `core-<name>.prisma`    | Vita Core   | A later split of Core models, such as `core-food.prisma` for the catalog. Same owner as `core.prisma`.                                     |
| `reference-data.prisma` | Vita Core   | Shared reference-data registry, imports, entities, provenance, classification, relationships, claims, and matches                          |
| `nutrition.prisma`      | Vita Core   | Core food-catalog extension: `FoodProfile` and `Nutrient`. Not a module file.                                                              |
| `<moduleId>.prisma`     | That module | Only models that module owns                                                                                                               |

A new table goes in the file of the service that owns it. `Food` is Core catalog data, so it goes in `core.prisma` (or `core-food.prisma`), not in `recipes.prisma`. Recipe rows go in `recipes.prisma` and carry `moduleId`. Pantry locations and stock go in `pantry.prisma`. Meal slots and meal plan entries go in `meal-planning.prisma`. `MealPlanEntry.recipeId` stores a recipe id and is not a Prisma relation. Shopping items go in `shopping.prisma`. A later module such as `apothecary` does not get a second recipe, stock, or shopping table.

Do not name a module `core` or `core-*`. Those file names belong to Vita Core. A feature module must not add a schema file for a service it does not own.

### 4.2 Ownership lint

`pnpm --filter @vita/api schema:ownership` checks the schema folder. CI runs it with `--base origin/<base-branch>` so the pull request diff is checked too. The command needs the API build (`node apps/api/dist/prisma/schema-ownership-cli.js`).

The lint rejects:

1. **Another owner's models.** A change may edit models, fields, enums, or indexes for only one owner.
   - A module change may edit `prisma/schema/<moduleId>.prisma`, add a migration under `prisma/migrations`, and change that module's code plus the API wiring it needs (`apps/api/src` and `apps/api/test`). It must not change `core.prisma`, `core-*.prisma`, `reference-data.prisma`, `nutrition.prisma`, or another module's schema file. A versioned event may also update the other module's `module.json` when the Core event catalog changes.
   - A Core change may edit `core.prisma`, `core-*.prisma`, `reference-data.prisma`, and `nutrition.prisma`. It may also touch module files when the change includes Core platform code under `apps/api/src`, `apps/api/test`, `packages/contracts`, `packages/core`, `packages/types`, `packages/ui`, or `packages/units`. A change that only touches one module's tree and then edits Core models is rejected.
   - Comments, whitespace, and field order do not count. Adding or removing a schema file counts.
2. **Duplicate declarations.** The same model, enum, or composite type name in two `.prisma` files.
3. **Cross-owner foreign keys.** A Prisma relation (a field whose type is another owner's model, including `@relation`) is rejected. That includes a relation from a module to Core and from Core to a module. Store the other owner's public id as a scalar (`foodId String? @db.Uuid`) and read or write through that owner's service or a versioned event. Relations inside one owner are allowed, including between `core.prisma`, `core-*.prisma`, `reference-data.prisma`, and `nutrition.prisma`. Using a Core enum such as `UnitSystem` is not a foreign key.
4. **A second schema path or migration directory.** Every `.prisma` file must be a direct child of `apps/api/prisma/schema/`. The only Prisma config is `apps/api/prisma.config.ts`, and it must set `schema` to `prisma/schema` and `migrations.path` to `prisma/migrations`. The only migration directory is `apps/api/prisma/migrations`. The generator and datasource blocks belong in `core.prisma`. Tooling must not pass `--schema` or point at `schema.prisma`.

Ownership is the file name. Review and the lint both apply.

Wave 1 nutrition models (#21, #22, #23, #24, #52) use this map. Put them in the owning file and add a migration to the single history. Do not reset the database to move a model between files.

### 4.3 Enablement versus data

`InstanceModule.enabled = false` keeps domain rows. Uninstalling code and deleting data are separate, explicit actions. A `moduleId` that disappears from the catalog is ignored and logged. The enablement row is not deleted.

## 5. Shared entities

Authoritative owners. Other modules use the exported service or a versioned event. They MUST NOT `INSERT`, `UPDATE`, or `DELETE` these tables from their own code, and they MUST NOT import another module's repository to do it.

### 5.1 Core reference data

Owner: Vita Core. Issues #260 and #261.

Imported reference data is instance-wide. Custom household items set `householdId` and follow the same household isolation as custom `Food` rows. Entity kinds, domains, relationship types, claim types, and data-source codes are strings, so a new kind or source does not need a PostgreSQL enum. Staging tables stay separate from these normalized tables. `Food`, `NutritionImport`, and the linked-food models remain until later issues switch their code.

Reads and writes go through the Core services in `apps/api/src/reference-data/`. Domains register entity kinds, identifier schemes, relationship types, and claim types in code. Descriptor synchronization updates `DataSource` and never downloads a dataset.

A plant, its essential oil, a tincture, an infusion, and each constituent are separate `ReferenceEntity` rows. Preparations point at the plant with `derived_from`. An oil points at its compounds with `contains_constituent` and an amount range. A safety claim stays on the entity and `SourceRecord` that reported it.

### 5.2 Household catalog (`Food`)

Owner: the catalog service (Core). Issue #21.

- Shared by the household. Custom items (`source` `USER`) may omit nutrition. Columns, the `source` field, and the custom-food API are in [nutrition-data.md](nutrition-data.md).
- `category` is free-form text, not a closed enum. Domain tags are not columns on `Food`.
- Domain tags (`food`, with `edible` as an input alias, plus `apothecary`, `cleaning`, `brewing`, and `supplement`) are stored on `PantryItem` (issue #30). Phase 1 items default to `food`. Kitchen pantry queries default to that tag. An explicit category filter includes other tags or `all`. A later Core change can copy the same tags onto `Food`. This pantry change does not add columns to the catalog.
- Imported foods arrive through staging and a source translator ([DESIGN.md](../DESIGN.md) section 7.1). All nutrition sources use the shared import core. USDA FoodData Central remains the first source. The running app does not call USDA or any other nutrition service except for a bulk download an admin explicitly starts. `NutritionImport` and the `Usda*` tables in `core.prisma` are USDA staging. [nutrition-ingestion.md](nutrition-ingestion.md) describes the three layers and the bulk importer that reads a local FoodData Central CSV directory, then calls the translator. Branded Foods stay off unless the import sets `includeBranded`.
- Recipes, pantry, and the food log read this catalog. They do not read staging.
- Linked foods live in `core.prisma`. Source foods stay intact. A saved `foodId` may be a `Food` id or a `LinkedFood` id. `FoodService` resolves either one. Existing saved references keep their current food until a user selects a combined food.
- Search is `GET /foods?q=`. It reads this catalog, not staging. The full-text column and trigram index are added with that query. [nutrition-data.md](nutrition-data.md) describes the endpoint.

### 5.3 Storage locations and stock

Owner: the pantry service. Issues #30 and #31.

- `PantryLocation` in `pantry.prisma`: household name, sort order, optional `parentId`, soft delete. A location cannot be its own parent. A cycle is rejected with a clear error. Seeded names are Pantry, Fridge, and Freezer, created when the household has no active locations. They can be renamed.
- Deleting a location that still has active items or child locations is rejected unless the request passes `moveToLocationId`. That moves the items and reparents the direct child locations, then soft-deletes the location. Stock quantity is unchanged.
- `PantryItem` is stock in one location. `foodId` is a scalar id of a Core `Food`, read through the catalog service, with no Prisma relation. Free-text rows group by normalized `nameKey`. The same `foodId`, or the same normalized name, can have a separate row in more than one location. The household total sums compatible units and says when the units cannot be combined.
- `categories` defaults to `food`. List, low-stock, and expiring queries default to that domain. `category=all` or another domain tag widens the filter.
- Consume (`POST /pantry/items/:id/consume` and `POST /pantry/consume`) subtracts a quantity in a compatible unit. An incompatible unit is rejected. The stored quantity cannot go below zero. Draws follow location sort order, then earliest expiry, and the response names each location and amount. Recipe cooking calls `previewRecipeDeduction` and `applyRecipeDeduction` with the recipe `moduleId`. Those draws follow earliest expiry, then a stable location and item tie-breaker, and they skip pantry rows the caller cannot access.

### 5.4 Recipe and formula engine

Owner: the recipe service. Issues #26 and #40.

- The tables are `Recipe`, `RecipeIngredient`, `RecipeStep`, `RecipeIngredientHeading`, `RecipeStepHeading`, and `RecipeExtraTime` in `recipes.prisma`. `RecipeIngredient.foodId` stores a Core `Food` id and is read through the catalog service. `RecipeIngredient.subRecipeId` stores another recipe id in the same book. The parent does not copy the sub-recipe's ingredients or steps. A read expands accessible sub-recipes, scaled to the amount used. Deleting a recipe that is still linked as a sub-recipe is rejected. Extra times are named durations beyond prep and cook; total time includes them.
- `Recipe.moduleId` is required, default `recipes`, indexed with `householdId`.
- Kitchen list, search, get, create, update, and delete use `householdId` and `moduleId = recipes`.
- Meal planning reads `moduleId = recipes` only.
- `apothecary`, `cleaning`, and `brewery` call the same service with their own `moduleId`. They do not add recipe tables.
- Module-specific fields wait for extension tables. Kitchen recipe tables do not gain those columns.
- Photos go through `FileAsset` (section 7), not a recipes-only upload stack. `Recipe.photoFileAssetId` stores that public id. `POST /recipes/:id/photo` uploads and attaches a household photo. A second upload replaces it and deletes the previous asset. `DELETE /recipes/:id/photo` clears the id and deletes the asset. Deleting the recipe deletes its photo the same way. Kitchen responses include `photo` with `contentUrl` and `thumbnailUrl` for the Core file routes. Those routes still require the session.
- `POST /recipes/:id/cook` reads the recipe, then asks the pantry service to preview or apply scaled ingredient deductions. Accessible sub-recipes are expanded into their ingredients, scaled to the amount used, including nested sub-recipes. The sub-recipe link line is not deducted as its own pantry item. An inaccessible sub-recipe contributes no ingredients. Ingredients with no Food link, no visible stock, short stock, or incompatible units are reported. Apply may also create a Personal Food Log entry for the acting user through the Food Log service.

### 5.5 Shopping list

Owner: the shopping service. Issues #34, #35, #36, and #37.

- Any module adds items through this service. Phase 1 callers are meal planning, pantry low stock, and manual entry.
- `source` is `MANUAL` or `MEAL_PLAN`. `sourceModule` is the registry module id. Manual adds use `shopping`. Meal-plan generation uses `meal-planning`.
- Visibility is `HOUSEHOLD` (default), `PRIVATE` (creator only), or `SELECTED_USERS` (creator plus household members in a join table such as `ShoppingItemVisibleUser`). Enforced on every read, write, and check-off. An item the caller cannot see is not found.
- Store and category are optional. The household remembers a default store per item, then per category.
- Generated lines use `visibility = HOUSEHOLD`. Each generated line stores the inclusive meal-plan `generationStart` and `generationEnd`. `POST /meal-plan/generate-shopping-list` writes those lines through `ShoppingService`. Accessible sub-recipes are expanded into their ingredients, scaled to the amount used, including nested sub-recipes. Matching ingredients combine the same way other generated lines combine. The sub-recipe link line is not added as its own shopping item. An inaccessible sub-recipe contributes no ingredients. Regeneration for the same list and range does not duplicate visible generated items and does not reveal or change items the caller cannot see.

**Restock.** Checking an item off as bought publishes `shopping.item.purchased` version 1. Payload fields: `eventId`, `householdId`, `actorUserId`, `shoppingItemId`, `foodId` (nullable), `name`, `quantity`, `unit`, `locationId` (nullable), `sourceModule`, `restockRequested`, `expiryDate` (nullable). Unchecking publishes `shopping.item.unpurchased` version 1. Pantry records processed `eventId` values in `PantryRestockEvent` and the applied addition in `PantryRestockAddition`.

`restockRequested` is true only when the household restock setting is on, the shopper did not skip that item, and the item is `HOUSEHOLD`. Buying a `PRIVATE` or `SELECTED_USERS` item does not restock the household pantry and does not put that item's name or `foodId` on the event payload. The setting is household scope, key `shopping.restockPantry`, default true, stored in `HouseholdSetting`. A later second household does not share one switch. An instance admin turns it off. A user value cannot override it.

Pantry subscribes, checks the payload, and adds stock in one location: the shopper's choice, else the item's preferred or most recently used location, else the default location. Stock in other locations stays. The handler is idempotent on `eventId`. Shopping MUST NOT import the pantry module or write pantry tables. Issue #36.

### 5.6 Food log

Owner: the food log module. Issue #38.

- The table is `FoodLogEntry` in `food-log.prisma`. Rows carry `userId` and `householdId`. `eatenAt` is a timestamp. `recipeId`, `foodId`, and `photoAssetId` are scalar public ids. Recipes are read through `RecipeService`, foods through the catalog `FoodService`, and photos through Core `FileAssetService`. There is no Prisma relation to those owners.
- An entry needs at least one of `recipeId`, `foodId`, or free-text `title`. `title` may also copy the recipe or food name at log time. That copy is a snapshot (section 5.7), not a second `Food` row. Recipe logs store `servings`. Food logs store `quantity` and `unit`.
- `nutritionSnapshot` is JSONB computed with `@vita/core` `calculateRecipeNutrition` when a recipe or food is logged. Free-text entries, and foods or recipe lines without usable nutrition, are stored as missing or partial and stay flagged on `GET /food-log/totals`.
- Soft delete is `deletedAt`. Photos go through `FileAsset` as personal files owned by the entry's `userId`. Other household members cannot download those bytes. Domain rows store the asset id only. Existing food log photos were migrated to that personal owner.
- Core v2 makes Food Log Personal by default, owned by `userId`. Other members see an entry only through an explicit share or delegated management. Call sites stay on `AuthorizationService`. Shopping list visibility (section 5.5) is separate.
- Existing entries follow the recorded policy in [food-log-migration.md](food-log-migration.md). The applied default transitions those rows to Personal. Switching to household-visible access is the documented reverse adjustment.
- Recipes, pantry items, meal plan entries, and shopping items record `ownershipScope = HOUSEHOLD`. Creator and modifier columns stay attribution. Optional per-record privacy uses `visibility` and `privacyControllerUserId`, defaulting to the creator. Only that controller or an authorized delegate changes visibility.

### 5.7 Historical snapshots

A food log line MAY copy the name and quantity from the moment it was logged. That copy is a snapshot, not a second `Food` row. Say so on the model. The catalog remains the authority for the item.

### 5.8 Meal plan

Owner: the meal-planning module. Issue #32.

- `MealSlot` and `MealPlanEntry` live in `meal-planning.prisma`. Both are household-scoped and soft-deleted.
- A household with no active slots receives Breakfast, Lunch, Dinner, and Snacks. Those rows can be renamed and reordered. Deleting a slot that still has active entries is rejected, and those entries stay.
- `MealPlanEntry.date` is a calendar date. `slotId` references `MealSlot` in this module. `recipeId` is a scalar id of a kitchen recipe (`moduleId = recipes`). There is no Prisma relation to `Recipe`. The meal-planning service reads it through `RecipeService`. A free-text `title` can be stored instead of a recipe, or beside one. An entry needs at least one of them. `servings` defaults to 1.
- `GET /meal-plan?start=&end=` returns the household's slots and the active entries in that inclusive range. An entry includes a recipe summary when `recipeId` still names a kitchen recipe that household can read.
- `POST /meal-plan/copy-week` copies active entries from the seven days starting at `sourceWeekStart` onto the seven days starting at `targetWeekStart`. Day offsets and slots are preserved. The copy appends. Entries already in the target week are not updated or deleted. Copying a week onto the same start date is rejected.
- Voting on a plan is not part of Phase 1.

## 6. Identifiers and relationships

- Primary keys are UUIDs from PostgreSQL. Do not use display names as ids.
- State `onDelete`: restrict, cascade, or set null. Deleting a household member does not cascade-delete content that should keep a `createdById`. `createdById` is attribution (who created the row), not ownership.
- A foreign key across module boundaries stores a stable id. Reading the target still goes through the owner's service and a permission check. Holding a recipe id on a meal plan does not grant recipe access.

## 7. FileAsset

Owner: Vita Core. Issue #25.

Modules MUST NOT build their own upload stack, object storage client, or photo table of bytes.

The service provides create-upload, complete, authorize-download, and delete. A direct upload calls create and then complete. A row holds:

- UUID id.
- Owner scope: `householdId` and, when the file is personal, `userId`.
- `storageKey` on the self-hosted volume, plus optional `thumbnailKey`. Both are server-generated. No required cloud bucket. Bytes are not stored in the row.
- MIME type, byte size, and SHA-256 `checksum` of the stored original bytes. These are null while `status` is `PENDING` and set when `status` is `READY`.
- `createdById` (attribution, not ownership), timestamps, `deletedAt` for user content.
- Optional owner binding (`ownerModuleId`, `ownerResourceType`, `ownerResourceId`) and `sensitivity`. A download re-checks the owning record, so a private or Sensitive recipe photo is not available from household file scope alone.

Allowed uploads are JPEG, PNG, and WebP. The service checks the file header and decodes the image. A declared Content-Type that does not match the bytes is rejected. The maximum size is 10 MiB. A thumbnail is a WebP no wider or taller than 512 pixels.

HTTP routes require a session. The user and active household come from that session.

| Method   | Path                   | Purpose                                                                            |
| -------- | ---------------------- | ---------------------------------------------------------------------------------- |
| `POST`   | `/files`               | Multipart field `file`. Optional `personal` (`true` or `false`) and `householdId`. |
| `POST`   | `/files/uploads`       | Create a pending upload. JSON body, same optional fields.                          |
| `POST`   | `/files/:id/content`   | Complete a pending upload. Multipart field `file`.                                 |
| `GET`    | `/files/:id`           | Metadata. The storage key is not included.                                         |
| `GET`    | `/files/:id/content`   | Original bytes.                                                                    |
| `GET`    | `/files/:id/thumbnail` | Thumbnail bytes.                                                                   |
| `DELETE` | `/files/:id`           | Soft-delete the row and remove the stored bytes.                                   |

A missing session is 401. Download and delete call `AuthorizationService` and then the asset scope. Another household is denied. A personal file (`userId` set) is denied for every other user, including members of the same household. Those denials use the same not-found response as a missing id. A client `householdId` that does not match the session is 403.

`UPLOADS_DIR` is the directory inside the API container. Development compose mounts the `uploads_data` volume there and defaults to `/data/uploads`. Production compose mounts `uploads_data` at `/app/uploads` and sets `UPLOADS_DIR` to that path.

Domain rows store the asset id. A URL or id is not authorization. Bytes do not go in domain tables.

Backup of the volume is part of the still-open backup procedure in [DESIGN.md](../DESIGN.md). The service interface does not wait on that procedure.

## 8. Authorization and shopping visibility

`AuthorizationService` runs in the API, including inside repositories' callers. The database does not replace it. Row-level security is not used unless a later decision adds it. Handlers, commands, widgets, search, jobs, and file downloads call that service ([MODULES.md](MODULES.md) section 8).

Every query:

- Takes the user and active household from the server session.
- Rejects a mismatched household id from the client.
- Checks the declared permission.
- For `shopping-item`, delegates visibility to the shopping service.

Phase 1 policy: an active member of the active household is allowed permissions declared by enabled kitchen modules, except shopping items their visibility excludes. Core v2 swaps in ownership, sharing, access profiles, and delegated management without new call sites. Internal `<module>:read` / `<module>:write` primitives remain. Tests MUST cover another user and another household.

There are two ownership scopes: Personal and Household. Recipes, Pantry, Meal Planning, and Shopping Lists are household-owned. A private household record stays household-owned and has a privacy controller. Household administration cannot override an individual's privacy restrictions. `createdById` is attribution.

Disabled modules are not queried for principals they are disabled for. Hidden and Locked are per-user device-level UI privacy (Phase 3) on top of authorization, and filter that user's widgets, search, and commands. They are not columns that delete or hide rows from other members. See [ARCHITECTURE.md](ARCHITECTURE.md).

## 9. Settings and WorkspaceState

Settings scopes, highest precedence first for non-security values:

1. User
2. Module
3. Household
4. Instance

A user value MUST NOT override an authorization rule, grant a permission, or weaken shopping visibility. Resolution starts at the declaration's scope and walks toward instance, then the declared default. A user value does not override a household, module, or instance setting.

Declared values are stored by scope: `UserSetting` (user and household), `ModuleSetting` (module, no `householdId`), `HouseholdSetting` (household), and `InstanceSetting` (instance). Phase 1 has no per-user unit preference. Unit defaults stay the instance keys `volumeUnitSystem`, `weightUnitSystem`, and `lengthUnitSystem`, with nullable overrides on `InstanceModule`. That shipped path is not a second copy in these tables.

`core.theme` is the user appearance setting (`system`, `light`, or `dark`). `shopping.restockPantry` is the household boolean, default true, writable by an instance admin.

**Disabled, Locked, and Hidden** stay separate. Disabled is `InstanceModule.enabled`. Locked and Hidden are `UserModulePrivacy.locked` and `UserModulePrivacy.hidden` for that user, household, and module. Phase 1 stores the flags. Phase 3 is when unlock and the private area read them. A row for one member does not change another member's row or `enabled`.

`WorkspaceState` is Core. Phase 1 stores one workspace per (`userId`, `moduleId`) under `workspaceKey` `default`. The unique key is (`userId`, `moduleId`, `workspaceKey`) so a later named workspace is another key in this table, not a new store. `GET` and `PUT /workspace/:moduleId` read and write `default` for the signed-in user. A client-supplied user or household id is not the owner.

Columns:

- `schemaVersion`
- JSON `state` for open tabs, filters, selected record ids, and scroll or view state
- `updatedAt`

It is not a health record. Do not put credentials, tokens, food-log notes, symptoms, or private shopping bodies in it. Invalid, unknown-version, or unauthorized JSON is discarded on read. The client re-checks access before rendering.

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
- Reference imports: no `deletedAt`. Replace catalog rows by re-running that source's translator. The pair `(source, sourceId)` is the identity. `USDA_FDC` uses `fdc_id`. `CNF` and `OPEN_FOOD_FACTS` are reserved imported sources; their adapters are later work.
- Staging for a reference import is a workbench. Purge its raw rows by default as soon as translation succeeds or fails. Keep the import audit row (`source`, dataset version, timestamps, catalog row counts, `stagingPurgedAt`, `keepStaging`, report, and resume checkpoint). An explicit keep flag retains staging for debugging, including after a failure. Leftover staging and `keepStaging` staging expire after 7 days. Resume rereads the original files and does not keep raw staging by default. The next bulk import purges leftover staging from earlier failed imports that did not keep it, and from abandoned loads that are no longer running. A manual prune deletes staging left by the keep flag. Prune does not delete the audit row or the catalog. This is the standing rule for later reference-data importers (workouts, supplements, essential oils, herbs), not only USDA. Disk expectations for generic versus branded USDA files are in [nutrition-ingestion.md](nutrition-ingestion.md).

Do not invent a single retention period for health data. Export formats are still open. Lifecycle policies for suspension and deactivation, deletion and recovery, household departure and dissolution, household retention, personal retention, audit retention, and backups and restoration are still open. Household data stays household-owned when a member leaves, with attribution preserved.

## 12. Indexing

Index the columns queries actually filter: `householdId`, `moduleId`, foreign keys, `deletedAt`, and visibility. Add indexes with the migration that adds the query, not ahead of it.

## 13. Ready when

- New tables name an owner and a scope.
- Schema files match section 4, or the pre-split exception for Wave 1 nutrition work is explicit in the PR.
- Cross-module access is a service or event, covered by a test that a foreign module does not write the table.
- Shopping visibility and household isolation have tests.
- Disabling a module does not delete rows.
