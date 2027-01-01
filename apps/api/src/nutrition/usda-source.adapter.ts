import { access } from 'node:fs/promises';
import { join } from 'node:path';
import type { PlannedNutrient } from './catalog-plan.js';
import type {
  NutritionPrepareResult,
  NutritionSourceAdapter,
  NutritionSourceOptions,
  NutritionSqlClient,
  NutritionStreamHooks,
} from './pipeline/nutrition-source-adapter.js';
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
  finishUsdaNutrients,
  inspectUsdaDirectory,
  inspectUsdaStoredStaging,
  loadUsdaLookups,
  readUsdaStagingGroup,
  stageUsdaDirectory,
  translateUsdaGroup,
  validateUsdaStaging,
} from './usda-stream.js';

export interface UsdaSourceOptions extends NutritionSourceOptions {
  includeBranded: boolean;
}

export function usdaSourceOptions(
  options: NutritionSourceOptions = {},
): UsdaSourceOptions {
  return { includeBranded: options.includeBranded === true };
}

/** USDA FoodData Central adapter. Staging stays in USDA's CSV columns. */
export class UsdaSourceAdapter implements NutritionSourceAdapter {
  readonly importSource = 'USDA_FDC' as const;
  readonly catalogSource = 'USDA_FDC' as const;
  readonly displayName = 'USDA';
  readonly importMode = 'relational' as const;

  discoverDirectories(path: string): Promise<string[]> {
    return discoverUsdaDatasetDirectories(path);
  }

  async readFiles(directory: string): Promise<Record<string, string>> {
    return readUsdaDatasetFiles(directory);
  }

  prepareFiles(
    directory: string,
    files: unknown,
    options: NutritionSourceOptions,
  ): NutritionPrepareResult {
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
    db: NutritionSqlClient,
    importId: string,
    rows: unknown,
  ): Promise<void> {
    return insertUsdaStaging(db, importId, asUsdaStagingRows(rows));
  }

  deleteStaging(db: NutritionSqlClient, importId: string): Promise<number> {
    return deleteUsdaStagingRows(db, importId);
  }

  async readStaging(
    db: NutritionSqlClient,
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

  translate(staging: unknown, options: NutritionSourceOptions) {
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
    options: NutritionSourceOptions,
  ) {
    return inspectUsdaPreparedFiles(originalFiles, preparedFiles, options);
  }

  inspectTranslation(staging: unknown, options: NutritionSourceOptions) {
    return inspectUsdaTranslation(asUsdaStagingRows(staging), options);
  }

  classifyFailure(error: unknown) {
    return classifyUsdaFailure(error);
  }

  async inspectDirectory(
    directory: string,
    options: NutritionSourceOptions,
  ): Promise<NutritionPrepareResult> {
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
    db: NutritionSqlClient,
    importId: string,
    directory: string,
    options: NutritionSourceOptions,
    hooks: NutritionStreamHooks,
  ) {
    return stageUsdaDirectory(
      db,
      importId,
      directory,
      usdaSourceOptions(options).includeBranded,
      hooks,
    );
  }

  loadLookups(db: NutritionSqlClient, importId: string) {
    return loadUsdaLookups(db, importId);
  }

  countStagingFoods(db: NutritionSqlClient, importId: string) {
    return countUsdaStagingFoods(db, importId);
  }

  readStagingGroup(
    db: NutritionSqlClient,
    importId: string,
    offset: number,
    limit: number,
  ) {
    return readUsdaStagingGroup(db, importId, offset, limit);
  }

  translateGroup(
    group: unknown,
    lookups: unknown,
    options: NutritionSourceOptions,
    nutrientPlans: Map<string, PlannedNutrient>,
  ) {
    return translateUsdaGroup(
      group,
      lookups,
      usdaSourceOptions(options).includeBranded,
      nutrientPlans,
    );
  }

  validateStaging(db: NutritionSqlClient, importId: string) {
    return validateUsdaStaging(db, importId);
  }

  finishNutrients(nutrientPlans: Map<string, PlannedNutrient>) {
    return finishUsdaNutrients(nutrientPlans);
  }

  countDirectoryRows(directory: string) {
    return countUsdaDirectoryRows(directory);
  }

  countStoredStagingRows(db: NutritionSqlClient, importId: string) {
    return countUsdaStoredStagingRows(db, importId);
  }

  inspectStoredStaging(
    db: NutritionSqlClient,
    importId: string,
    options: NutritionSourceOptions,
  ) {
    return inspectUsdaStoredStaging(
      db,
      importId,
      usdaSourceOptions(options).includeBranded,
    );
  }

  async listInputFiles(
    directory: string,
    options: NutritionSourceOptions,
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
