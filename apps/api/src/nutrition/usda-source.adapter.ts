import { access } from 'node:fs/promises';
import { join } from 'node:path';
import type {
  CatalogTranslationPlan,
  PlannedNutrient,
} from './catalog-plan.js';
import { BUILTIN_DATA_SOURCE_DESCRIPTORS } from '../reference-data/data-source.descriptors.js';
import { NUTRITION_IMPORT_ENTITY_TYPES } from './nutrition-source-counts.js';
import type {
  ReferencePrepareResult,
  ReferenceSourceAdapter,
  ReferenceSourceOptions,
  ReferenceSqlClient,
  ReferenceStreamHooks,
} from '../reference-data/pipeline/reference-source-adapter.js';
import {
  discoverUsdaDatasetDirectories,
  prepareUsdaFiles,
  readUsdaDatasetFiles,
  UsdaBrandedOnlyDatasetError,
} from './usda-files.js';
import {
  parseUsdaFiles,
  USDA_OPTIONAL_FILES,
  USDA_REQUIRED_FILES,
  type UsdaStagingRows,
} from './usda-layout.js';
import {
  classifyUsdaFailure,
  countUsdaSourceRows,
  countUsdaStagingRows,
  inspectUsdaPreparedFiles,
  inspectUsdaTranslation,
} from './usda-import-report.js';
import { buildUsdaTranslationPlan } from './usda-plan.js';
import { deleteUsdaStagingRows, insertUsdaStaging } from './nutrition-write.js';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';
import {
  countUsdaDirectoryRows,
  countUsdaStagingFoods,
  countUsdaStoredStagingRows,
  inspectUsdaDirectory,
  inspectUsdaStoredStaging,
  loadUsdaLookups,
  readUsdaStagingGroup,
  stageUsdaDirectory,
  translateUsdaGroup,
  validateUsdaStaging,
} from './usda-stream.js';

export interface UsdaSourceOptions extends ReferenceSourceOptions {
  includeBranded: boolean;
}

export function usdaSourceOptions(
  options: ReferenceSourceOptions = {},
): UsdaSourceOptions {
  return { includeBranded: options.includeBranded === true };
}

/** USDA FoodData Central adapter. Staging stays in USDA's CSV columns. */
export class UsdaSourceAdapter implements ReferenceSourceAdapter<CatalogTranslationPlan> {
  readonly sourceCode = 'USDA_FDC' as const;
  readonly catalogSource = 'USDA_FDC' as const;
  readonly sourceDescriptor = BUILTIN_DATA_SOURCE_DESCRIPTORS[0]!;
  readonly domain = 'nutrition';
  readonly displayName = 'USDA';
  readonly entityTypes = NUTRITION_IMPORT_ENTITY_TYPES;
  readonly transformationVersion = 'usda-fdc-1';
  readonly importMode = 'relational' as const;
  private nutrientPlans = new Map<string, PlannedNutrient>();

  discoverDirectories(path: string): Promise<string[]> {
    return discoverUsdaDatasetDirectories(path);
  }

  async readFiles(directory: string): Promise<Record<string, string>> {
    return readUsdaDatasetFiles(directory);
  }

  prepareFiles(
    directory: string,
    files: unknown,
    options: ReferenceSourceOptions,
  ): ReferencePrepareResult {
    const usdaFiles = asUsdaFiles(files);
    const { includeBranded } = usdaSourceOptions(options);
    try {
      const prepared = prepareUsdaFiles(directory, usdaFiles, includeBranded);
      return {
        files: prepared.files,
        meta: { skippedBrandedFoods: prepared.skippedBrandedFoods },
      };
    } catch (error: unknown) {
      if (error instanceof UsdaBrandedOnlyDatasetError) {
        return {
          skipped: true,
          reason: `USDA directory ${directory} contains only Branded Foods. Set includeBranded to import it.`,
        };
      }
      throw error;
    }
  }

  parseFiles(files: unknown): UsdaStagingRows {
    return parseUsdaFiles(asUsdaFiles(files));
  }

  insertStaging(
    db: ReferenceSqlClient,
    importId: string,
    rows: unknown,
  ): Promise<void> {
    return insertUsdaStaging(db, importId, asUsdaStagingRows(rows));
  }

  deleteStaging(db: ReferenceSqlClient, importId: string): Promise<number> {
    return deleteUsdaStagingRows(db, importId);
  }

  async readStaging(
    db: ReferenceSqlClient,
    importId: string,
  ): Promise<UsdaStagingRows> {
    const [
      foods,
      nutrients,
      foodNutrients,
      foodPortions,
      measureUnits,
      foodCategories,
      brandedFoods,
    ] = await Promise.all([
      db.usdaFood.findMany({ where: { importId } }),
      db.usdaNutrient.findMany({ where: { importId } }),
      db.usdaFoodNutrient.findMany({ where: { importId } }),
      db.usdaFoodPortion.findMany({ where: { importId } }),
      db.usdaMeasureUnit.findMany({ where: { importId } }),
      db.usdaFoodCategory.findMany({ where: { importId } }),
      db.usdaBrandedFood.findMany({ where: { importId } }),
    ]);
    return {
      foods,
      nutrients,
      foodNutrients,
      foodPortions,
      measureUnits,
      foodCategories,
      brandedFoods,
    };
  }

  translate(staging: unknown, options: ReferenceSourceOptions) {
    return buildUsdaTranslationPlan(asUsdaStagingRows(staging), {
      includeBranded: usdaSourceOptions(options).includeBranded,
    });
  }

  countSourceRows(files: unknown) {
    return countUsdaSourceRows(files);
  }

  countStagingRows(rows: unknown) {
    return countUsdaStagingRows(asUsdaStagingRows(rows));
  }

  inspectPrepared(
    originalFiles: unknown,
    preparedFiles: unknown,
    options: ReferenceSourceOptions,
  ) {
    return inspectUsdaPreparedFiles(originalFiles, preparedFiles, options);
  }

  inspectTranslation(staging: unknown, options: ReferenceSourceOptions) {
    return inspectUsdaTranslation(asUsdaStagingRows(staging), options);
  }

  classifyFailure(error: unknown) {
    return classifyUsdaFailure(error);
  }

  async inspectDirectory(
    directory: string,
    options: ReferenceSourceOptions,
  ): Promise<ReferencePrepareResult> {
    const { includeBranded } = usdaSourceOptions(options);
    try {
      const inspected = await inspectUsdaDirectory(directory, includeBranded);
      return {
        files: { directory },
        meta: {
          skippedBrandedFoods: inspected.skippedBrandedFoods,
          totalBytes: inspected.totalBytes,
        },
      };
    } catch (error: unknown) {
      if (error instanceof UsdaBrandedOnlyDatasetError) {
        return {
          skipped: true,
          reason: `USDA directory ${directory} contains only Branded Foods. Set includeBranded to import it.`,
        };
      }
      throw error;
    }
  }

  stageFromDirectory(
    db: ReferenceSqlClient,
    importId: string,
    directory: string,
    options: ReferenceSourceOptions,
    hooks: ReferenceStreamHooks,
  ) {
    return stageUsdaDirectory(
      db,
      importId,
      directory,
      usdaSourceOptions(options).includeBranded,
      hooks,
    );
  }

  loadLookups(db: ReferenceSqlClient, importId: string) {
    this.nutrientPlans = new Map();
    return loadUsdaLookups(db, importId);
  }

  countStagingGroups(db: ReferenceSqlClient, importId: string) {
    return countUsdaStagingFoods(db, importId);
  }

  readStagingGroup(
    db: ReferenceSqlClient,
    importId: string,
    offset: number,
    limit: number,
  ) {
    return readUsdaStagingGroup(db, importId, offset, limit);
  }

  translateGroup(
    group: unknown,
    lookups: unknown,
    options: ReferenceSourceOptions,
  ) {
    const plan = translateUsdaGroup(
      group,
      lookups,
      usdaSourceOptions(options).includeBranded,
      this.nutrientPlans,
    );
    return {
      ...plan,
      nutrients: [...this.nutrientPlans.values()],
    };
  }

  validateStaging(db: ReferenceSqlClient, importId: string) {
    return validateUsdaStaging(db, importId);
  }

  countDirectoryRows(directory: string) {
    return countUsdaDirectoryRows(directory);
  }

  countStoredStagingRows(db: ReferenceSqlClient, importId: string) {
    return countUsdaStoredStagingRows(db, importId);
  }

  inspectStoredStaging(
    db: ReferenceSqlClient,
    importId: string,
    options: ReferenceSourceOptions,
  ) {
    return inspectUsdaStoredStaging(
      db,
      importId,
      usdaSourceOptions(options).includeBranded,
    );
  }

  async listInputFiles(
    directory: string,
    options: ReferenceSourceOptions,
  ): Promise<Array<{ name: string; path: string }>> {
    const { includeBranded } = usdaSourceOptions(options);
    const names = [
      ...USDA_REQUIRED_FILES,
      'foundation_food.csv',
      ...(includeBranded ? USDA_OPTIONAL_FILES : []),
    ];
    const files: Array<{ name: string; path: string }> = [];
    for (const name of names) {
      const path = await resolveUsdaInputFile(directory, name);
      if (path !== null) {
        files.push({ name: path.endsWith('.gz') ? `${name}.gz` : name, path });
      }
    }
    return files;
  }
}

async function resolveUsdaInputFile(
  directory: string,
  name: string,
): Promise<string | null> {
  for (const candidate of [
    join(directory, name),
    join(directory, `${name}.gz`),
  ]) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // Try the gzip sibling next.
    }
  }
  return null;
}

function asUsdaFiles(files: unknown): Record<string, string> {
  if (typeof files !== 'object' || files === null || Array.isArray(files)) {
    throw new NutritionIngestionError('USDA import files must be an object.');
  }
  const record = files as Record<string, unknown>;
  const parsed: Record<string, string> = {};
  for (const [name, value] of Object.entries(record)) {
    if (typeof value !== 'string') {
      throw new NutritionIngestionError(`USDA file "${name}" must be text.`);
    }
    parsed[name] = value;
  }
  return parsed;
}

function asUsdaStagingRows(rows: unknown): UsdaStagingRows {
  if (typeof rows !== 'object' || rows === null) {
    throw new NutritionIngestionError('USDA staging rows are missing.');
  }
  return rows as UsdaStagingRows;
}
