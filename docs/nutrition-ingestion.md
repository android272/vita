# Nutrition ingestion

Nutrition imports use three layers. Recipes, the pantry, and the food log read only the third. The running app does not call USDA, or any other nutrition service, during search or catalog reads.

Every source uses the shared import core in `apps/api/src/reference-data/pipeline/`. That core owns the `ReferenceImport` lifecycle, domain writer batches, advisory locks, staging purge, leftover cleanup, and prune. A source adapter supplies file discovery, staging, validation, and translation. USDA FoodData Central is the first adapter. Canadian Nutrient File (CNF) is the second. The USDA and CNF bulk importers (CLI, BullMQ job, and admin HTTP route) call that core. An instance admin can start a one-click download or a zip upload from Settings → Nutrition for USDA or CNF. Those jobs fetch or unpack a CSV zip only after that explicit admin action, then reuse the same importer. The generic `nutrition:import` CLI accepts `--source` and can prune across registered sources. After an import finishes, or after a failed import that already wrote catalog batches, Vita rebuilds combined foods for that source. A rebuild error is reported separately and does not change the import result. Pruning staging does not change combined foods.

## The three layers

```text
source files  ->  staging (source shape)  ->  translator (plain code)  ->  Vita food tables
```

| Layer            | What it holds                                                                                                       | Who reads it                                                     |
| ---------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Staging          | One source's files in that source's own columns, plus a record of the load                                          | That source's translator                                         |
| Translation      | No tables. One TypeScript module per source                                                                         | The import job, when it exists                                   |
| Vita food tables | `ReferenceEntity`, `FoodProfile`, `SourceRecord`, `Nutrient`, `FoodNutrient`, `FoodPortion`, and linked-food tables | Recipes, pantry, food log, `GET /foods/:id`, and `GET /foods?q=` |

[nutrition-data.md](nutrition-data.md) is the catalog. This document is how rows get there.

Staging and the import record live in `apps/api/prisma/schema/core.prisma`. They are instance-wide: no `householdId` and no `deletedAt`. The migration is in `apps/api/prisma/migrations` and is applied by the single Core runner.

### 1. Staging

`ReferenceImport` is one load.

| Column                                                     | Meaning                                                                                                              |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `sourceCode`                                               | `USDA_FDC` or `CNF`. `OPEN_FOOD_FACTS` is reserved for a later adapter.                                              |
| `datasetVersion`                                           | The label the loader was given, such as `FoodData Central December 2025`.                                            |
| `loadedAt`                                                 | When the files were stored in staging.                                                                               |
| `translationStatus`                                        | `LOADING` while staging is being written, `LOADED` after a successful load, then `SUCCEEDED` or `FAILED`.            |
| `translatedAt`                                             | When translation last succeeded. A later failure leaves this timestamp in place.                                     |
| `errorMessage`, `errorDetails`                             | The latest failure. Cleared when a later translation succeeds.                                                       |
| `domain`                                                   | Domain that owns the writer, such as `nutrition`.                                                                    |
| `entityCounts`                                             | Counts keyed by domain-defined entity types from the last successful translation. Null until then.                   |
| `totalImportedCount`                                       | Primary imported-record count from the last successful translation. Null until then.                                 |
| `stagingRowCount`                                          | Staging rows deleted when staging was purged. Null until a purge.                                                    |
| `stagingPurgedAt`                                          | When those staging rows were deleted. Null while they are still stored.                                              |
| `keepStaging`                                              | True when the importer was asked to keep raw staging rows. A later bulk import leaves those rows in place.           |
| `report`                                                   | Versioned JSON summary of the run. Null on imports recorded before reports existed. Survives staging purge.          |
| `checkpointPhase`, `checkpointFile`, `checkpointOrdinal`   | Last committed resume checkpoint. Interrupted runs become `FAILED` and stay resumable while a checkpoint is present. |
| `checkpointCounts`, `checkpointOptions`, `checkpointFiles` | Accumulated counts, source options, and a SHA-256 fingerprint of each input file. No raw source rows.                |
| `resumeExpiresAt`, `resumeSupersededAt`                    | Resume is refused after 7 days, and after a newer import of the same source starts.                                  |

Each load inserts a new import row. Loading the same dataset version again does not replace the previous staging rows. Translation always names one import id, so an older load can be translated again without the files.

Staging rows are inserted in bounded batches. The import starts as `LOADING` and becomes `LOADED` only after every staging row for that import is stored. A load that fails keeps the audit row as `FAILED`, saves a partial report, and purges that import's staging unless `keepStaging` is set. Translation refuses a `LOADING` import. That keeps a crashed or unfinished load from publishing a partial catalog. The load holds a PostgreSQL advisory lock for that import. At the start of the next bulk import, a `LOADING` row whose lock is free is treated as abandoned: its staging is purged, the audit row is marked `FAILED`, `stagingPurgedAt` and `stagingRowCount` are set, and the last saved report is kept or marked incomplete. A `LOADING` import that still holds the lock is left alone.

### Import reports

Every source writes the same versioned report on `ReferenceImport.report`. The shared core collects it. Each adapter contributes source-specific read, skip, reject, and unmapped-code counts. The report is small summary data. It is not a copy of staging, and it stores no raw rows, cell contents, ingredient text, or product descriptions.

For foods, nutrient definitions, food nutrients, portions, and reference data such as categories and measures:

| Count      | Meaning                                                                                |
| ---------- | -------------------------------------------------------------------------------------- |
| `read`     | Source rows read from the files.                                                       |
| `staged`   | Rows committed to staging.                                                             |
| `imported` | New catalog rows committed. Counted only after that write's transaction commits.       |
| `updated`  | Existing catalog rows committed again. A rolled-back group is not counted.             |
| `skipped`  | Rows intentionally excluded by a rule, such as USDA branded foods left out by default. |
| `rejected` | Invalid rows.                                                                          |

Nutrient definitions are counted as catalog `Nutrient` rows. `read` and `staged` count the source definition rows. `imported` counts definitions created by this run. `updated` counts definitions that already existed and were written again. Food nutrients and portions follow their food: a new food's rows are imported, and a re-imported food's replacement rows are updated. Reference data is staged for translation and is not written as its own catalog table, so its imported and updated counts stay 0.

Rejected and skipped rows are grouped by entity type and a stable reason code such as `missing_value`, `negative_amount`, `missing_reference`, `duplicate_id`, `unknown_file_layout`, or `branded_excluded`. Each group stores a count and up to five sample source ids. If a row has no source id, the sample stores the file name and row number. Unmapped codes are grouped by source code. The report keeps at most 50 reason groups and 100 unmapped-code groups. Remaining groups add to an other count. Parser messages that include an offending cell value are not copied into the report.

The report records milliseconds for reading, staging, validating and translating, writing the catalog, and purging, plus the total. Download and upload jobs also save downloading and extracting durations. Reports are saved for successful and failed runs before staging is purged. A failure stores the partial report and the failing phase. If a bulk import fails while reading or validating files, before an import record exists, Vita creates a `FAILED` import with that partial report. A dataset skipped entirely, such as a USDA folder that contains only branded foods, still appears in the skipped-directory summary and does not create an import row.

`GET /reference-data/imports/:id` returns the report. Settings Nutrition lists the latest ten runs across sources. Instance admins are the only readers, through `NutritionImportAuthorizer` and `AuthorizationService`.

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

`NutritionIngestionService.loadUsdaStaging` in `apps/api/src/nutrition` takes the dataset version and the CSV text. It does not open a path, start a queue, or expose an HTTP route. It calls the shared core, which asks the USDA adapter to parse and insert staging. `UsdaBulkImportService` reads a local directory and calls the same core.

### 2. Translation

`buildUsdaTranslationPlan` is the USDA translator. It is ordinary TypeScript. Canonical names, units, tiers, and parent links live in `canonical-nutrients.ts`. There is no expression language and no shared engine that a second source would configure.

The shared core reads that import's staging through its adapter and writes the catalog. USDA translation still goes through `NutritionIngestionService.translateUsdaImport`. It does not read the CSV again. Pass `{ includeBranded: true }` to publish branded foods. The default leaves them in staging.

What the USDA translator writes:

| Vita column                                          | USDA source                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SourceRecord.sourceCode`                            | `USDA_FDC`                                                                                                                                                                                                                                                                                                                                                    |
| `SourceRecord.sourceRecordId`                        | `food.fdc_id`                                                                                                                                                                                                                                                                                                                                                 |
| `ReferenceEntity.canonicalName`                      | `food.description`                                                                                                                                                                                                                                                                                                                                            |
| `FoodProfile.foodCategory`                           | `food_category.description` for `food_category_id`. When that id is empty and the food is branded, `branded_food.branded_food_category`. The same category is stored in the `usda_fdc_food_category` scheme.                                                                                                                                                  |
| `FoodProfile.brand`                                  | `branded_food.brand_name` when branded foods are included. Otherwise null.                                                                                                                                                                                                                                                                                    |
| `FoodProfile.isPackaged`                             | True for branded foods. Otherwise false.                                                                                                                                                                                                                                                                                                                      |
| `ReferenceEntity.householdId`                        | null                                                                                                                                                                                                                                                                                                                                                          |
| `Nutrient.code`                                      | Vita's canonical code when the USDA number is mapped (`calories`, `protein`, `retinol`). USDA `208`, `957`, and `958` all become `calories`. Unmapped numbers stay `nutrient.nutrient_nbr`. When the number is empty, `FDC-` plus `nutrient.id`.                                                                                                              |
| `Nutrient.name`, `Nutrient.unit`                     | Canonical name and normalized unit when mapped (`Calories`, `kcal`, `g`, `mg`, `mcg`). Unmapped rows keep the USDA name and a normalized unit.                                                                                                                                                                                                                |
| `Nutrient.displayTier`, `parentCode`, `displayOrder` | Display metadata from the canonical taxonomy. Unmapped nutrients use `detailed`. Compound children keep their own rows and name a parent (`retinol` → `vitamin_a_rae`).                                                                                                                                                                                       |
| `FoodNutrient.amountPer100g`                         | `food_nutrient.amount`. USDA already stores this per 100 g. A blank amount is skipped because the source recorded no value. A negative amount is skipped the same way. Scientific notation is expanded, and extra decimal places are rounded half-up to 6 places so the value fits `Decimal(16, 6)`. Portion `gram_weight` stays a strictly positive decimal. |
| `FoodPortion.gramWeight`                             | `food_portion.gram_weight`. It must be greater than zero.                                                                                                                                                                                                                                                                                                     |
| `FoodPortion.description`                            | `portion_description` and `modifier` when they are present. Otherwise the amount plus the measure unit name.                                                                                                                                                                                                                                                  |
| `FoodPortion.volumeAmount`, `volumeUnit`             | Set together when `measure_unit.name` is a volume unit Vita knows (`cup`, `tablespoon`, `teaspoon`, `milliliter`, `fl oz`, and the rest of that list in `usda-plan.ts`) and `amount` is a positive number. `undetermined` (measure unit id `9999`) does not set a volume.                                                                                     |

Published data types are `foundation_food` and `sr_legacy_food`. `branded_food` is published only when `includeBranded` is true. These known types are not catalog rows: `survey_fndds_food`, `sample_food`, `sub_sample_food`, `agricultural_acquisition`, `market_acquisition`. The bulk importer drops them before staging. If a staging load still contains one, translation skips it. Any other `data_type` is an error.

A nutrient code that already exists is reused. Re-running translation updates that row's name, unit, display tier, parent, and display order from the current taxonomy. USDA numbers that were previously stored as catalog codes (`208`, `203`) are renamed onto the canonical codes. Kilocalorie rows `208`, `957`, and `958` collapse onto `calories`.

The plan is checked before any catalog row is written. A plan that fails validation writes nothing. After that check, nutrient definitions are written and merged in their own transaction. Foods are then written in bounded groups of 250. Each group is its own transaction and writes those foods together with all of their nutrients and portions, so a food is never committed without them or with a mix of old and new values. Every source uses those grouped short transactions. Inside each transaction, catalog rows are still written in bounded batches sized to stay under PostgreSQL's bind-parameter limit. Existing foods keep their ids: the writer updates those rows in batches, deletes their previous nutrients and portions in batches, and inserts the replacement nutrients and portions in batches. New foods are inserted in batches. When two catalog nutrient rows must become one canonical nutrient, the extra `FoodNutrient` rows are moved or dropped with set-based statements, then the extra nutrient is deleted. Each transaction has a 120-second limit. The groups are sized so a write stays well under that limit, including a re-import that deletes old nutrients and portions first. `translationStatus` becomes `SUCCEEDED` only after every group is written. If a group fails, that group's transaction rolls back, earlier groups stay in the catalog, `translationStatus` is set to `FAILED`, and the error is stored. An explicit resume of the same import id continues from the last committed catalog batch and does not rewrite foods already committed. Starting a new import instead of resuming remains allowed. Foods from an earlier successful translation stay. The core then purges that import's staging unless `keepStaging` is set. If that cleanup fails, the core logs the cleanup error and still reports the original translation error. Progress reports "Reading source files", "Staging dataset", "Importing foods and nutrients", and "Cleaning up staging" when each stage starts, and then updates processed rows and bytes while those stages run. Percentages do not move backward within a run. The CLI prints those counters, and Settings → Nutrition shows them on the active batch. One shared session lock serializes imports across sources, including CLI and worker runs, because every source writes the same nutrient definitions. If another import holds that lock, the new run fails with a clear message.

Running the translator again for the same import updates foods with that `source` and `sourceId`. It replaces their nutrients and portions. It does not insert a second food, nutrient, or portion. It does not delete USDA foods that are absent from this import.

Staging purge deletes that import's raw staging rows in bounded batches, then records `stagingPurgedAt` and `stagingRowCount`. A purge that stops mid-way leaves `stagingPurgedAt` null, so prune can finish the remaining rows. Catalog foods stay.

### 3. Vita's food tables

Imported foods are `ReferenceEntity` rows with a `FoodProfile` and a `SourceRecord`, plus `Nutrient`, `FoodNutrient`, and `FoodPortion` in [nutrition-data.md](nutrition-data.md). Imported rows use source codes `USDA_FDC`, `CNF`, `OPEN_FOOD_FACTS`, or `VITA`. `householdId` is null. The API can read them and cannot edit or soft-delete them. Replacing them is that source's translator's job. Catalog writes look up foods by `(sourceCode, sourceRecordId)`, so one source never updates another source's food or a `USER` food. Source records are never merged, overwritten, or averaged across sources. Nutrient definitions stay shared. USDA still merges kilocalorie energy codes onto `calories`. Another source reuses an existing nutrient when it maps to that code, and a conflicting unit fails instead of overwriting the stored definition.

## Adding a later source

Streaming readers live in the shared core. They accept plain files and gzip files detected by the gzip signature, decode UTF-8 across chunk boundaries, and parse CSV, tab-separated records, and JSON Lines. Batches are limited by row count and bytes, and the next batch is read only after the current batch is written. A single record is capped at 1 MiB. Relational sources stage each file in bounded batches, then translate and write bounded groups of foods. Independent-record sources stage, translate, and write each batch, then delete that batch's staging unless `keepStaging` is set.

A new source, including Vita's own nutrition database, does not change the tables the app reads. It adds an adapter on the shared core:

1. A data-source string code and staging tables whose columns are that source's own fields. Put them in `core.prisma` (the catalog and these imports are Core) and add one migration under `apps/api/prisma/migrations`.
2. A typed adapter that names its import source, catalog food source, and display name; discovers and reads local files; owns its staging tables, including batch insert and deleting one import's rows; validates the file layout and rows; and translates staging into the shared catalog plan. Nutrients map to canonical codes in `canonical-nutrients.ts`. Keep that source's options typed. Do not add a mapping configuration or a shared rules engine.
3. Register the adapter in the source registry. The core then owns load, translation, grouped catalog writes, locks, purge, leftover cleanup, and prune. An unknown column or a missing required column throws before any insert.

Recipes, the pantry, and the food log keep reading the catalog. They do not read the new staging tables. If that source changes its layout, change its staging columns and its translator. Leave the other translators and the core alone. Importing or pruning one source never deletes another source's retained staging or foods.

Food source codes are `USDA_FDC`, `CNF`, `OPEN_FOOD_FACTS`, `VITA`, and `USER`. Import `sourceCode` values are strings on `DataSource`, `ReferenceImport`, and `SourceRecord`, so a new source does not need a PostgreSQL enum change. `USER` foods are not imports. Households create them through `POST /foods`, with or without a source loaded. The CNF adapter writes instance-wide, read-only foods. Open Food Facts remains a later adapter; this catalog can already store those foods as instance-wide, read-only rows.

## USDA bulk import

Download the CSV files from [FoodData Central](https://fdc.nal.usda.gov/download-datasets) when you use the CLI or the server-path HTTP route. Use the Foundation Foods CSV and the SR Legacy CSV. Extract each zip. The importer reads the folder that contains `food.csv`, or a parent folder whose children are those extracts. It does not read the zip.

Settings → Nutrition can download those same official CSV zips, or accept a zip upload, when an instance admin starts the job. The worker extracts the zip to a managed temporary directory, runs this importer, and deletes the zip and extracted CSVs when the job finishes, including on failure.

Record the release in `--dataset-version`, for example `FoodData Central December 2025`. That label is stored on `ReferenceImport` and on each `SourceRecord`. Importing again uses the same `USDA_FDC` source code and `fdc_id`. Matching foods are updated and keep their entity ids. A second food row is not inserted. Each run still adds its own `ReferenceImport` audit row.

Branded Foods stay off unless the command sets the flag. A folder that contains only `branded_food` rows is skipped. A mixed folder drops those rows before staging. Known non-published types (`sample_food`, `sub_sample_food`, `market_acquisition`, `agricultural_acquisition`, `survey_fndds_food`) are also dropped before staging, including rows with an empty `description`. Matching `food_nutrient.csv` and `food_portion.csv` rows for excluded `fdc_id`s are dropped, and `food_portion.csv` rows whose `fdc_id` is empty are dropped. When `foundation_food.csv` is present, `foundation_food` rows are limited to the active `fdc_id`s in that file. When `foundation_food.csv` is absent, every `foundation_food` row in `food.csv` is kept.

### Disk

Sizes move with each USDA release. Plan from the compressed download, and leave room for the uncompressed CSV plus PostgreSQL:

| Dataset          | Compressed CSV | What to plan for                                                                                                                                                                        |
| ---------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Foundation Foods | tens of MB     | A few hundred MB of disk while the CSV is extracted and staging exists. After purge, the catalog is much smaller than the CSV.                                                          |
| SR Legacy        | tens of MB     | Same order of magnitude as Foundation Foods.                                                                                                                                            |
| Branded Foods    | about 1–2 GB   | Several GB uncompressed. `food_nutrient.csv` is most of that. PostgreSQL needs on the order of 10 GB free for the load, indexes, and WAL. The catalog that remains is still several GB. |
| Full download    | about 2 GB     | Dominated by Branded Foods. Leave it out unless `includeBranded` is set.                                                                                                                |

Generic imports (Foundation plus SR Legacy) are the default because they fit a small household server. Branded is explicit because it does not.

The importer streams CSV and gzip-compressed CSV from disk. It does not hold a whole multi-gigabyte file in memory. Small USDA lookup tables (nutrient definitions, categories, and measure units) may stay in memory, with documented caps of 10,000 rows each. Active Foundation Food ids are capped at 50,000. Do not point the importer at a zip.

### Command

Build the API first (`pnpm --filter @vita/api build`). `DATABASE_URL` must point at the Vita database. The CLI does not start Redis and does not call USDA.

```bash
pnpm --filter @vita/api usda:import -- import \
  --path /path/to/FoodData_Central_foundation_food_csv \
  --dataset-version "FoodData Central December 2025"

pnpm --filter @vita/api usda:import -- import \
  --path /path/to/extracted-datasets \
  --dataset-version "FoodData Central December 2025" \
  --include-branded \
  --keep-staging

pnpm --filter @vita/api usda:import -- resume \
  --import <uuid> \
  --path /path/to/FoodData_Central_foundation_food_csv

pnpm --filter @vita/api usda:import -- prune
pnpm --filter @vita/api usda:import -- prune --import <uuid>

pnpm --filter @vita/api nutrition:import -- import \
  --source USDA_FDC \
  --path /path/to/FoodData_Central_foundation_food_csv \
  --dataset-version "FoodData Central December 2025"

pnpm --filter @vita/api nutrition:import -- resume \
  --import <uuid> \
  --path /path/to/FoodData_Central_foundation_food_csv

pnpm --filter @vita/api nutrition:import -- prune
pnpm --filter @vita/api nutrition:import -- prune --source USDA_FDC

pnpm --filter @vita/api nutrition:import -- report --import <uuid>
pnpm --filter @vita/api usda:import -- report --import <uuid>
```

The USDA-only prune commands continue to prune only USDA imports. `nutrition:import prune` without `--source` purges every registered source.

`--include-branded` and `--keep-staging` are off when they are omitted. Progress is written to the API log. A failure is printed and the process exits non-zero. The JSON summary on stdout is the audit of that run and includes each dataset report. On failure, the report is printed to stderr after the error. `report --import` prints the stored report for one import id.

When `USDA_IMPORT_ROOT` is set, the path must resolve inside that directory. Symlinks that leave it are rejected. When it is unset, the CLI accepts an absolute directory the process can read.

### Admin HTTP

The routes require a session whose instance role is `ADMIN` (`AuthGuard` and `AdminGuard`). The handler loads that user again and calls `AuthorizationService` (`nutrition:import` on Core, plus an active household membership). A household member is `403` `Admin role is required.` No session is `401`.

`USDA_IMPORT_ROOT` must be set for the server-path route. The `path` in the body is resolved inside it. A path outside that directory is `400`. Download and upload do not need `USDA_IMPORT_ROOT`. They write to a `vita-usda` directory under the process temp folder, or to `USDA_IMPORT_TEMP` when that variable is set.

| Method | Path                                          | Effect                                                                                                                                                       |
| ------ | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET`  | `/reference-data/imports/usda/overview`       | Catalog counts, the latest ten `ReferenceImport` rows across sources, retained staging, official datasets, and the active batch.                             |
| `POST` | `/reference-data/imports/usda/download`       | Queue official Foundation Foods and/or SR Legacy downloads. Body: `{ "datasets": ["foundation", "sr_legacy"] }`. `202` and the batch job ids.                |
| `POST` | `/reference-data/imports/usda/upload`         | Multipart zip upload (`file`, optional `datasetVersion`). Validates size, zip-slip, and CSV layout, then queues the import.                                  |
| `POST` | `/reference-data/imports/usda`                | Queue an import from a server path. `202` and `{ "jobId", "state": "queued" }`. Body: `path`, `datasetVersion`, optional `includeBranded` and `keepStaging`. |
| `GET`  | `/reference-data/imports/usda/jobs/:jobId`    | Job state, progress, result, and error text.                                                                                                                 |
| `GET`  | `/reference-data/imports/:id`                 | The `ReferenceImport` audit row, including its report when one was saved.                                                                                    |
| `POST` | `/reference-data/imports/usda/prune`          | Purge staging. Optional body `{ "importId" }`. Omit it to purge every USDA import that still has staging.                                                    |
| `POST` | `/reference-data/imports/:id/resume`          | Queue a resume of a failed import from a server path. Body: `{ "path" }`.                                                                                    |
| `POST` | `/reference-data/imports/:id/resume/upload`   | Resume a failed download or upload by supplying the original zip again.                                                                                      |
| `POST` | `/reference-data/imports/:id/resume/download` | Re-download the official zip for a failed download import, then resume. If the official file changed, start a new import.                                    |

The queue name is `reference-import`, the prefix is `vita`, and the job names are `usda-fdc` (server path) and `usda-fdc-acquire` (download or upload). Selected datasets run one after another because the worker concurrency is 1. While a batch is waiting or running, a new import returns `409`. The worker checks the user row again, so a demoted or deactivated admin does not finish the import. The job is not retried. Redis holds the queue. PostgreSQL holds the import. Admin download, upload, path import, and prune write a Core `ADMIN_ACTION` audit row.

The download worker fetches only these official CSV zips, and only after an admin starts the job. After each download it checks that the zip contains the six required CSV files. If USDA serves an incomplete archive, the worker deletes that file and retries up to 5 times. If every attempt is incomplete, the job fails and asks the admin to retry or upload the official zip.

- Foundation Foods: `https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_foundation_food_csv_2026-10-29.zip`
- SR Legacy: `https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip`

Zip extraction rejects path traversal, absolute entry names, and archives larger than 64 MiB compressed. Catalog search and `GET /foods` never fetch those URLs.

### Staging retention

Staging tables are a workbench, not a second copy of the catalog. This is the standing rule for USDA and for later reference-data importers (workouts, supplements, essential oils, herbs, and anything else that arrives as someone else's bulk file):

1. Purge that import's raw staging rows by default as soon as translation succeeds.
2. Keep the lightweight import audit row: `sourceCode`, `domain`, `datasetVersion`, timestamps, `entityCounts`, `totalImportedCount`, `stagingRowCount`, `stagingPurgedAt`, `keepStaging`, and `report`.
3. Offer an explicit keep flag for development or debugging (`--keep-staging`, `keepStaging: true`). Those rows stay until someone prunes them, including after a failed translation. Leftover staging and `keepStaging` staging expire after 7 days.
4. When translation fails, keep the audit row with `translationStatus` `FAILED` and the error text, and purge that import's staging by default. Set `stagingPurgedAt` and `stagingRowCount`. If the cleanup itself fails, log it and still report the original import error. Catalog foods stay.
5. At the start of each bulk import, purge staging left by earlier `FAILED` imports that did not set `keepStaging`, including failed imports from before `keepStaging` was recorded. Also purge staging from abandoned `LOADING` imports whose load is no longer running. Do not remove staging that was retained with `keepStaging`, and do not touch a `LOADING` import that is still running.
6. Provide a manual prune that deletes staging for retained batches, including `keepStaging` failures. Prune does not delete the audit row and does not delete catalog foods. Running it again is a no-op for a batch that is already purged.
7. Do not call the source's network API from the running app. A new source adds its own staging tables, its own translator, and the same purge-by-default behavior.

A multi-directory import commits each dataset as it succeeds. A later dataset's failure leaves the earlier catalog rows in place and reports the directory that failed. Re-running the import updates those foods instead of duplicating them. Purged staging cannot be translated again. Run the import from the files.

### Resume

Resume is explicit. The operator names the failed import id and supplies the original files again. Vita holds the shared import lock for the whole resume, verifies the source, file fingerprints, and options before writing, and rejects a changed or missing file without changing the checkpoint. A succeeded or currently running import cannot be resumed. Gzip files are decompressed from the beginning, but records already committed are not processed again.

The checkpoint stores the phase, current file, last committed record ordinal or food cursor, accumulated counts, source options, and file fingerprints. It is written in the same short transaction as the catalog batch it describes. Raw staging is still purged by default after success or failure. Resume therefore rereads the original files as streams. Relational sources rebuild staging when it was purged, then translate only foods after the last committed catalog checkpoint. Staging kept with `keepStaging` may be reused only while those rows still exist. Checkpoints survive on the audit row for 7 days so a resume does not depend on keeping raw staging. Starting a new import instead of resuming remains allowed. A newer import of the same source marks older unfinished imports as no longer resumable.

Interrupted runs, including a crash during translation, are marked `FAILED` when their lock is free. Staging is purged unless `keepStaging` is set. A run that still holds its lock is left alone.

## Canadian Nutrient File bulk import

Download the official CNF 2026 ZIP from [open.canada.ca](https://open.canada.ca/data/en/dataset/1b6139bd-ed7e-4043-bc28-ff00e10f3109): [cnf_fcen_all-files-data_2026.zip](https://open.canada.ca/data/dataset/1b6139bd-ed7e-4043-bc28-ff00e10f3109/resource/019f2a90-e3a9-489d-b6e1-f74f4ba1d006/download/cnf_fcen_all-files-data_2026.zip). The CLI never downloads that file. Point `--path` at the ZIP or at an extracted directory. Temporary extracted files are deleted after the import, including on failure.

Settings → Nutrition can download that same official ZIP, or accept a zip upload, when an instance admin starts the job. The worker extracts the zip to a managed temporary directory, runs this importer, and deletes the zip and extracted CSVs when the job finishes, including on failure. Catalog search and `GET /foods` never fetch the official URL.

The published files are UTF-8 with a byte order mark. The loader strips the mark and decodes UTF-8 strictly. Pass `--encoding windows-1252` for a legacy copy. Invalid bytes fail the import. They are not replaced.

CNF 2026 merged refuse, yield, and conversion factors into `Measure_Weight_Conversion.csv`. `Measure_Weight_Conversion` is the weight in grams. The loader stages `Food_Name.csv`, `CNF_Food_Group.csv`, `Nutrient_Name.csv`, `Nutrient_Amount.csv`, `Measure_Weight_Conversion.csv`, `Measure_Type.csv`, and `Measure_Name.csv`. Food source and nutrient source files are provenance lookups and are ignored. Headers are validated against the published files, including `ScientificName` and `Measure_Description_and_Unit_EN`.

| Vita column                              | CNF source                                                                           |
| ---------------------------------------- | ------------------------------------------------------------------------------------ |
| `Food.source`                            | `CNF`                                                                                |
| `Food.sourceId`                          | `Food_Code`                                                                          |
| `Food.name`                              | `Food_Description_EN`                                                                |
| `Food.description`                       | `Food_Description_FR`, replaced on re-import                                         |
| `Food.category`                          | English CNF food group                                                               |
| `FoodNutrient.amountPer100g`             | `Nutrient_Amount`, already per 100 g                                                 |
| `FoodPortion.gramWeight`                 | `Measure_Weight_Conversion` for measure type 6                                       |
| `FoodPortion.description`                | English measure name                                                                 |
| `FoodPortion.volumeAmount`, `volumeUnit` | Set only when the English measure unambiguously describes a volume, such as `250 ml` |

Refuse (type 3) and yield (type 9) measures are skipped. Foods with no English name, portions whose weight rounds to zero or less, and rows that reference a missing food, nutrient, or measure are rejected and reported. Blank and negative nutrient amounts follow the USDA skip rules. Nutrient mapping is in [cnf-nutrient-mapping.md](cnf-nutrient-mapping.md). CNF foods stay separate from USDA foods even when `USDA_NDB_Code` is present.

The dataset is published under the [Open Government Licence - Canada](https://open.canada.ca/en/open-government-licence-canada). Credit it as `Canadian Nutrient File, Health Canada, 2026`. Vita is not endorsed by Health Canada.

```bash
pnpm --filter @vita/api nutrition:import -- import \
  --source cnf \
  --path /path/to/cnf_fcen_all-files-data_2026.zip \
  --dataset-version "Canadian Nutrient File 2026"

pnpm --filter @vita/api nutrition:import -- import \
  --source CNF \
  --path /path/to/extracted-cnf \
  --dataset-version "Canadian Nutrient File 2026" \
  --encoding windows-1252 \
  --keep-staging

pnpm --filter @vita/api nutrition:import -- prune --source CNF
```

When `USDA_IMPORT_ROOT` is set, the CNF path must resolve inside that directory. The same staging purge, `--keep-staging`, and prune rules apply.

### Admin HTTP

The CNF routes use the same `AuthGuard`, `AdminGuard`, and `NutritionImportAuthorizer` checks as USDA. A household member is `403`. No session is `401`.

`USDA_IMPORT_ROOT` must be set for the server-path route. Download and upload do not need `USDA_IMPORT_ROOT`. They write to the same managed temp directory as USDA download and upload.

| Method | Path                                      | Effect                                                                                                            |
| ------ | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/reference-data/imports/cnf/overview`    | CNF catalog counts, recent CNF `ReferenceImport` rows, retained CNF staging, the official dataset, and the batch. |
| `POST` | `/reference-data/imports/cnf/download`    | Queue the official CNF 2026 download. Body: `{ "dataset": "cnf_2026" }`. The client never supplies a URL.         |
| `POST` | `/reference-data/imports/cnf/upload`      | Multipart zip upload (`file`, optional `datasetVersion`). Validates size, zip-slip, and CSV layout, then queues.  |
| `POST` | `/reference-data/imports/cnf`             | Queue an import from a server path. Body: `path`, `datasetVersion`, optional `keepStaging`.                       |
| `GET`  | `/reference-data/imports/cnf/jobs/:jobId` | Job state, progress, result, and error text.                                                                      |
| `POST` | `/reference-data/imports/cnf/prune`       | Purge CNF staging. Optional body `{ "importId" }`. Omit it to purge every CNF import that still has staging.      |

The queue name is `reference-import`. CNF jobs are `cnf` (server path) and `cnf-acquire` (download or upload). They share the worker concurrency of 1 with USDA. While any nutrition import is waiting or running, a new import returns `409`. The worker checks the user row again, so a demoted or deactivated admin does not finish the import. Admin download, upload, path import, and prune write a Core `ADMIN_ACTION` audit row.

The download worker fetches only this official ZIP, and only after an admin starts the job:

- `https://open.canada.ca/data/dataset/1b6139bd-ed7e-4043-bc28-ff00e10f3109/resource/019f2a90-e3a9-489d-b6e1-f74f4ba1d006/download/cnf_fcen_all-files-data_2026.zip`

That URL redirects to `opencanada.blob.core.windows.net`. The worker follows HTTPS redirects only to `open.canada.ca` or that blob host, and it does not store or log the signed redirect URL. After each download it checks that the zip contains the seven required CSV files. If the archive is incomplete, the worker deletes that file and retries up to 5 times.
