# Nutrition data

Vita stores nutrition in its own tables. Recipes, the pantry, and the food log read those tables. The running app does not call USDA, or any other nutrition service.

Imports use the three layers in [DESIGN.md](../DESIGN.md) section 7.1: staging in the source's own shape, one plain-code translator per source, and these tables. [nutrition-ingestion.md](nutrition-ingestion.md) is the pipeline, including the local USDA bulk importer and the purge-by-default staging rule. This document is the catalog those translators write, and the custom foods a household adds itself.

## Tables

Catalog models live in `apps/api/prisma/schema/core.prisma`. Linked-food models live in `apps/api/prisma/schema/core.prisma`. The catalog is Core data. A module does not get its own food table. The migration is in `apps/api/prisma/migrations`, applied by the single Core runner.

| Model                | Scope                                                     | Role                                                                                                                                                                         |
| -------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Food`               | Household for `USER`. Instance-wide for imported sources. | One catalog item. Not every row is edible, and a row does not need nutrition.                                                                                                |
| `Nutrient`           | Instance                                                  | Reference row: `code`, `name`, unit of the amount (`g`, `kcal`, `mg`, `mcg`), `displayTier`, optional `parentCode`, and `displayOrder`. No `householdId` and no `deletedAt`. |
| `FoodNutrient`       | Follows the food                                          | Links one food to one nutrient with `amountPer100g` (`DECIMAL(16, 6)`).                                                                                                      |
| `FoodPortion`        | Follows the food                                          | `description`, `gramWeight` in grams, and optional `volumeAmount` plus `volumeUnit`.                                                                                         |
| `LinkedFood`         | Instance                                                  | Combined food built from linked imported foods. Unlinked foods stay separate.                                                                                                |
| `LinkedFoodMember`   | Instance                                                  | One imported food inside a linked food.                                                                                                                                      |
| `LinkedFoodNutrient` | Follows the linked food                                   | Combined `amountPer100g` and the source food that supplied it.                                                                                                               |
| `LinkedFoodPortion`  | Follows the linked food                                   | Combined portion and the source food that supplied it.                                                                                                                       |

`Food` columns:

| Column                   | Rule                                                                                                                                           |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                     | UUID from PostgreSQL.                                                                                                                          |
| `householdId`            | Required for `source = USER`. Null for imported sources. A check constraint enforces that split.                                               |
| `name`                   | Required.                                                                                                                                      |
| `description`            | Optional.                                                                                                                                      |
| `source`                 | `USDA_FDC`, `CNF`, `OPEN_FOOD_FACTS`, `VITA`, or `USER`.                                                                                       |
| `sourceId`               | Stable id within `source`. The pair `(source, sourceId)` is unique. The API generates a UUID for `USER`. Translators set the source's own id.  |
| `category`               | Free-form text, nullable. It is not a closed enum. A household can file herbs, vinegar, baking soda, or cleaning supplies in the same catalog. |
| `brand`                  | Optional.                                                                                                                                      |
| `sourceDataset`          | Optional source dataset, such as USDA `foundation_food`. Other adapters may leave it null.                                                     |
| `deletedAt`              | Set when a household soft-deletes a `USER` food. Imported rows cannot have `deletedAt`.                                                        |
| `createdById`            | The member who created a `USER` food. Null for imports.                                                                                        |
| `createdAt`, `updatedAt` | `timestamptz`.                                                                                                                                 |

`FoodPortion.volumeUnit` is a volume unit id from `@vita/units` (`cup`, `mL`, and the rest). `volumeAmount` and `volumeUnit` are stored together or not at all. Gram weight is always required and is greater than zero. Density is that mass over that volume. Vita does not assume a density. `@vita/units` `convert` takes the portion as an explicit density when a caller turns volume into mass.

`amountPer100g` and portion weights are decimal strings on the API (`"304"`, `"12.5"`), so a value is not rounded through binary floating point in JSON.

## Source

`USDA_FDC` is FoodData Central after a translator writes it. `CNF` is Health Canada's Canadian Nutrient File after the CNF translator writes it. `OPEN_FOOD_FACTS` is Open Food Facts. That value can be stored now; its importer is later work. `VITA` is Vita's own reference data, written the same way. Imported sources are instance-wide: `householdId` is null, and every household can read them. The pair `(source, sourceId)` is unique, so two sources may share a `sourceId` and still be different foods.

`USER` is a custom item owned by the active household. It may omit nutrients and portions. Creating one does not require a nutrition source to be loaded first. When a nutrient `code` is new, the request includes `name` and `unit` and the catalog adds that reference row. When the code already exists, a different name or unit is rejected. Codes are stored uppercase.

Domain and edibility tags (`food`, `edible`, `apothecary`, `cleaning`, and the rest) are not columns on `Food`. Issue #30 adds them. Kitchen views will default to edible items then. This catalog does not guess that a row is food.

## Who can change a row

| Source                                       | Read                    | Update                                             | Delete                                             |
| -------------------------------------------- | ----------------------- | -------------------------------------------------- | -------------------------------------------------- |
| `USER` in the active household               | Yes, until soft-deleted | Yes                                                | Soft delete (`deletedAt`)                          |
| `USER` in another household                  | Not found               | Not found                                          | Not found                                          |
| `USDA_FDC`, `CNF`, `OPEN_FOOD_FACTS`, `VITA` | Yes                     | `403` `Imported <source> foods cannot be changed.` | `403` `Imported <source> foods cannot be deleted.` |
| Soft-deleted `USER`                          | Not found               | Not found                                          | Not found                                          |

Imported rows stay in place until that source's translator replaces them. The API does not soft-delete them and does not hard-delete them.

The household id on a `USER` row is the session's active household. A `householdId` in the body or query is only a claim. A different id is `403`. A missing session is `401`. A signed-in user with no household membership is `403`.

The catalog is not a module. `AuthorizationService` is still the check. A read is allowed when `recipes:read`, `pantry:read`, or `food_log:read` is allowed for the session. A write uses the matching `:write` permission. If recipes, pantry, and the food log are all disabled, the routes return `404` `The food catalog is not available.` The rows stay.

## Attribution

Credit nutrition data sources only on Settings → Data sources and About, and on a standalone food’s details (`/foods/:id`). Those pages list USDA FoodData Central, Health Canada’s Canadian Nutrient File, and Open Food Facts, with the license, the required credit, and a statement that Vita transformed the data into its own format. `GET /nutrition/sources` tells a signed-in household member whether each of those sources has imported foods, the food count, and the latest successful dataset version. A source with no foods is shown as not imported. That response omits import errors, file paths, and other admin-only details. Import controls stay on Settings → Nutrition.

A recipe’s source is `Recipe.sourceUrl`: where the household got that recipe. Do not show ingredient data sources on recipe pages, recipe ingredient lists, recipe food search, or the shared nutrition facts used by recipes and the food log.

## HTTP

| Method   | Path                 | Effect                                                                                                                                                 |
| -------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST`   | `/foods`             | Create a `USER` food. `201` and the food, including nutrients and portions.                                                                            |
| `GET`    | `/foods?q=`          | Search foods this household can read. See Search below.                                                                                                |
| `GET`    | `/foods/:id`         | That food, a combined linked food (`source` `LINKED`), or `404`.                                                                                       |
| `GET`    | `/nutrition/sources` | Imported status, food count, and latest successful dataset version for USDA, CNF, and Open Food Facts. Member-readable. Omits import errors and paths. |
| `PATCH`  | `/foods/:id`         | Update a `USER` food. A present `nutrients` or `portions` array replaces that set. An empty array clears it.                                           |
| `DELETE` | `/foods/:id`         | Soft-delete a `USER` food. `200` and the food as it was.                                                                                               |

`POST /foods` with `{ "name": "White vinegar", "category": "cleaning supplies" }` is a valid custom food. `category` can be any short text, including values that are not USDA food groups. `source` other than `USER`, `sourceId`, and domain fields (`tags`, `domain`, `edible`) are rejected rather than stored.

Shared HTTP types are `FoodRecord`, `FoodSearchQuery`, `FoodSearchPage`, `CreateFoodInput`, and `UpdateFoodInput` in `@vita/types`. The web client calls search through `searchFoods`.

## Search

`GET /foods?q=` searches foods the signed-in household can read: its `USER` rows, plus instance-wide imported rows. Another household's custom foods are left out. Soft-deleted foods are left out. The query does not read nutrition staging and does not call USDA. Catalog lookup on Data sources and About uses this search, including Open Food Facts products when they are stored.

`q` is required, trimmed, and at most 200 characters. `source` is optional: `USDA_FDC`, `CNF`, `OPEN_FOOD_FACTS`, `VITA`, or `USER`. `limit` defaults to 20 and cannot be higher than 50. `offset` defaults to 0 and cannot be higher than 10000. A `householdId` query is only a claim. A different household is `403`.

The body is `{ query, source, limit, offset, total, foods }`. `source` is null when the request did not filter. `foods` is that page of `FoodRecord` values, including nutrients and portions. A page past the end has `foods: []` and the real `total`.

Matching uses PostgreSQL full-text search and trigram search. The text config is `simple`, over `name`, `description`, `brand`, and `category`. The `food_search_vector` trigger stores that document on `Food.searchVector`. A GIN index covers the document. A GIN trigram index on `name` (`pg_trgm`) covers substrings and typos. Migration `20261221233000_add_food_search` creates the extension, the column, the indexes, and the trigger. The API does not write `searchVector`.

A higher text score sorts first. When the text score ties, `USER` and `VITA` sort before imported reference rows such as `USDA_FDC`, `CNF`, and `OPEN_FOOD_FACTS`, then by name, then by id. A closer text match still beats a custom food. The weights are `FOOD_SOURCE_SEARCH_RANK` and `FOOD_SEARCH_WEIGHT` in `apps/api/src/catalog/food-search-rank.ts`.

A missing session is `401`. A signed-in user with no household is `403`. When recipes, pantry, and the food log are all disabled, search returns `404` `The food catalog is not available.` The rows stay.

## Calculation

`calculateRecipeNutrition` in `@vita/core` turns foods, ingredient quantities, and a serving count into per-recipe and per-serving nutrient totals. It is pure: it does not read the database, the filesystem, or the network, and it does not call USDA. A `FoodRecord` can be passed as a food. Callers add `densityGramsPerMilliliter` only when the food has no volume portion and they know the density in grams per milliliter.

Nutrient amounts are stored per 100 g. The function converts each ingredient to grams, then scales those amounts.

- Mass units (`mg`, `g`, `kg`, `oz`, `lb`, including aliases such as `pound`) convert with `@vita/units` `convert`.
- Volume units convert with a matching `FoodPortion`. The portion's gram weight and volume are the density passed to `convert`. A portion in another volume unit still matches, because both sides are volume. When several portions disagree, an exact unit match wins if those matches agree. Disagreeing matches are reported and not guessed. A portion description such as `1 cup`, with no volume fields, counts as that portion's gram weight. If no portion matches, `densityGramsPerMilliliter` is used. Vita does not assume a density, including the density of water.
- Count units (`each`, `pinch`, `dash`, `clove`, `slice`) and other portion names use the matching portion's `gramWeight`. A description such as `2 slices` is the weight of two of that portion. Portion ids match before descriptions.

The result status is `complete` or `partial`. `complete` means every ingredient was included and the serving count was usable. A partial result lists every problem in `issues` and on the ingredient: missing food, duplicate food, non-positive or non-finite quantity, unknown unit, length unit, volume with no portion and no density, unknown or ambiguous portion, invalid portion or density, missing or invalid nutrient, or an invalid serving count. Ingredients that cannot be converted are left out of the totals. A nutrient line is `partial` when any ingredient did not contribute to it, including an ingredient that failed earlier, so a total is never presented as complete when something was skipped. Invalid servings still return per-recipe totals and set per-serving totals to null. Amounts are binary64 numbers, the same kind `@vita/units` returns, and are not rounded for display.

## Recipe nutrition endpoint

`GET /recipes/:id/nutrition` is the kitchen HTTP wrapper. It loads the recipe for the session household and `moduleId = recipes`, loads each linked `Food` through the catalog service, and calls `calculateRecipeNutrition`. It does not read staging and does not call USDA. An ingredient with no `foodId`, or a `foodId` the household can no longer read, is passed through as a missing food.

`perRecipe` is the ingredient total. It does not change when servings change. `perServing` is `perRecipe` divided by the servings count. With no query, that count is the stored `Recipe.servings`. A `servings` query uses that value instead and does not write the recipe or its ingredient quantities. The response names both: `storedServings` is the row, `servings` is the divisor, and `servingsSource` is `stored` or `query`. Updating the recipe's servings and calling the endpoint again uses the new stored count.

`status` is `complete` or `partial`. `issues` lists every ingredient or nutrient that could not be calculated, and each ingredient line repeats its own `issues`. An ingredient with no Food link uses `MISSING_FOOD` and the message says it has no Food link. A volume quantity with no matching portion and no density uses `MISSING_VOLUME_CONVERSION`.

A missing session is `401`. A disabled recipes module is `404`. Another household, or a row stored under another `moduleId`, is `404`. A `householdId` query that does not match the session is `403`. An unusable `servings` query is `400`.

`RecipeNutritionResponse`, `RecipeResponse`, and `RecipePhoto` are the shared types in `@vita/types`.
