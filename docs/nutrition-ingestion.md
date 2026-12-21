# Nutrition ingestion

Nutrition imports use three layers. Recipes, the pantry, and the food log read only the third. The running app does not call USDA, or any other nutrition service, and this pipeline does not download files.

Issue #22 is the import job, the CLI, and the admin endpoint. Those call the pipeline below. They are not part of this document's code.

## The three layers

```text
source files  ->  staging (source shape)  ->  translator (plain code)  ->  Vita food tables
```

| Layer            | What it holds                                                              | Who reads it                                    |
| ---------------- | -------------------------------------------------------------------------- | ----------------------------------------------- |
| Staging          | One source's files in that source's own columns, plus a record of the load | That source's translator                        |
| Translation      | No tables. One TypeScript module per source                                | The import job, when it exists                  |
| Vita food tables | `Food`, `Nutrient`, `FoodNutrient`, `FoodPortion`                          | Recipes, pantry, food log, and `GET /foods/:id` |

[nutrition-data.md](nutrition-data.md) is the catalog. This document is how rows get there.

Staging and the import record live in `apps/api/prisma/schema/core.prisma`. They are instance-wide: no `householdId` and no `deletedAt`. The migration is in `apps/api/prisma/migrations` and is applied by the single Core runner.

### 1. Staging

`NutritionImport` is one load.

| Column                         | Meaning                                                                          |
| ------------------------------ | -------------------------------------------------------------------------------- |
| `source`                       | `USDA_FDC` today. A later source adds its own enum value.                        |
| `datasetVersion`               | The label the loader was given, such as `FoodData Central December 2025`.        |
| `loadedAt`                     | When the files were stored in staging.                                           |
| `translationStatus`            | `LOADED` after a successful load, then `SUCCEEDED` or `FAILED`.                  |
| `translatedAt`                 | When translation last succeeded. A later failure leaves this timestamp in place. |
| `errorMessage`, `errorDetails` | The latest failure. Cleared when a later translation succeeds.                   |

Each load inserts a new import row. Loading the same dataset version again does not replace the previous staging rows. Translation always names one import id, so an older load can be translated again without the files.

USDA staging tables store CSV cells as text. Empty cells are null. The columns are USDA's names, not Vita's:

| Table              | USDA file           | Identity |
| ------------------ | ------------------- | -------- |
| `UsdaFood`         | `food.csv`          | `fdc_id` |
| `UsdaNutrient`     | `nutrient.csv`      | `id`     |
| `UsdaFoodNutrient` | `food_nutrient.csv` | `id`     |
| `UsdaFoodPortion`  | `food_portion.csv`  | `id`     |
| `UsdaMeasureUnit`  | `measure_unit.csv`  | `id`     |
| `UsdaFoodCategory` | `food_category.csv` | `id`     |
| `UsdaBrandedFood`  | `branded_food.csv`  | `fdc_id` |

`branded_food.csv` is optional. The other six files are required. `market_country`, `trade_channel`, and `microbe_data` on `food.csv`, and `material_code` on `branded_food.csv`, are stored when the file has that column and are null when it does not. Foundation Foods and SR Legacy downloads omit those food columns. The full download includes them.

A required column that is missing, or a column this loader does not list, stops the load. Nothing is written: no import row, no staging rows, and no food rows. The error names the file and the column, for example `USDA food.csv is missing required column "description".`

Other USDA files (lab methods, samples, microbes, input foods) are not staged. The catalog translator does not read them. Adding one means adding a staging table and changing the USDA translator, which is the intended place for a layout change.

`NutritionIngestionService.loadUsdaStaging` in `apps/api/src/nutrition` takes the dataset version and the CSV text. It does not open a path, start a queue, or expose an HTTP route.

### 2. Translation

`buildUsdaTranslationPlan` is the USDA translator. It is ordinary TypeScript. There is no mapping table, no expression language, and no shared engine that a second source would configure.

`NutritionIngestionService.translateUsdaImport` reads that import's staging rows and writes the catalog. It does not read the CSV again. Pass `{ includeBranded: true }` to publish branded foods. The default leaves them in staging.

What the USDA translator writes:

| Vita column                              | USDA source                                                                                                                                                                                                                                                               |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Food.source`                            | `USDA_FDC`                                                                                                                                                                                                                                                                |
| `Food.sourceId`                          | `food.fdc_id`                                                                                                                                                                                                                                                             |
| `Food.name`                              | `food.description`                                                                                                                                                                                                                                                        |
| `Food.category`                          | `food_category.description` for `food_category_id`. When that id is empty and the food is branded, `branded_food.branded_food_category`.                                                                                                                                  |
| `Food.brand`                             | `branded_food.brand_name` when branded foods are included. Otherwise null.                                                                                                                                                                                                |
| `Food.householdId`                       | null                                                                                                                                                                                                                                                                      |
| `Nutrient.code`                          | `nutrient.nutrient_nbr`, uppercased. When the number is empty, `FDC-` plus `nutrient.id`.                                                                                                                                                                                 |
| `Nutrient.name`, `Nutrient.unit`         | `nutrient.name` and `nutrient.unit_name`, unchanged                                                                                                                                                                                                                       |
| `FoodNutrient.amountPer100g`             | `food_nutrient.amount`. USDA already stores this per 100 g. A blank amount is skipped because the source recorded no value.                                                                                                                                               |
| `FoodPortion.gramWeight`                 | `food_portion.gram_weight`. It must be greater than zero.                                                                                                                                                                                                                 |
| `FoodPortion.description`                | `portion_description` and `modifier` when they are present. Otherwise the amount plus the measure unit name.                                                                                                                                                              |
| `FoodPortion.volumeAmount`, `volumeUnit` | Set together when `measure_unit.name` is a volume unit Vita knows (`cup`, `tablespoon`, `teaspoon`, `milliliter`, `fl oz`, and the rest of that list in `usda-plan.ts`) and `amount` is a positive number. `undetermined` (measure unit id `9999`) does not set a volume. |

Published data types are `foundation_food` and `sr_legacy_food`. `branded_food` is published only when `includeBranded` is true. These known types stay in staging and are not catalog rows: `survey_fndds_food`, `sample_food`, `sub_sample_food`, `agricultural_acquisition`, `market_acquisition`. Any other `data_type` is an error.

A nutrient code that already exists is reused when the name and unit match. A different name or unit stops the translation. The existing definition is left as it is, including a custom food's nutrient.

The write runs in one database transaction after the plan has been checked. A failure rolls that transaction back, sets `translationStatus` to `FAILED`, and stores the error. No partial `Food` rows from that attempt remain. Foods from an earlier successful translation stay.

Running the translator again for the same import updates foods with that `source` and `sourceId`. It replaces their nutrients and portions. It does not insert a second food, nutrient, or portion. It does not delete USDA foods that are absent from this import.

### 3. Vita's food tables

`Food`, `Nutrient`, `FoodNutrient`, and `FoodPortion` are the catalog in [nutrition-data.md](nutrition-data.md). Imported rows use `source` `USDA_FDC` or, later, `VITA`. `householdId` is null. The API can read them and cannot edit or soft-delete them. Replacing them is this translator's job.

## Adding a later source

A new source, including Vita's own nutrition database, does not change the tables the app reads. It adds three things:

1. A `NutritionImportSource` value and staging tables whose columns are that source's own fields. Put them in `core.prisma` (the catalog and these imports are Core) and add one migration under `apps/api/prisma/migrations`.
2. A translator module of plain TypeScript, next to `usda-plan.ts`, that reads those staging tables and upserts `Food`, `Nutrient`, `FoodNutrient`, and `FoodPortion`. Vita's own database uses `source` `VITA` and a `sourceId` that translator chooses. Do not add a mapping configuration or a shared rules engine.
3. A load function that validates that source's file layout and inserts staging rows for one `NutritionImport`. An unknown column or a missing required column throws before any insert.

Recipes, the pantry, and the food log keep reading the catalog. They do not read the new staging tables. If that source changes its layout, change its staging columns and its translator. Leave the other translators alone.

`FoodSource` is `USDA_FDC`, `VITA`, and `USER`. A source that is none of those needs a new enum value and a migration. `USER` foods are not imports. Households create them through `POST /foods`, with or without a source loaded.
