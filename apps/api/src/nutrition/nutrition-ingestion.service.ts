import { Injectable } from '@nestjs/common';
import {
  isNutritionImportSource,
  type NutritionImportSource,
} from '@vita/types';
import type { NutritionImport } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hasControlCharacter } from '../repository/plain-text.js';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';
import {
  insertUsdaStaging,
  usdaCatalogFoodGroups,
  writeUsdaFoodGroup,
  writeUsdaNutrientDefinitions,
} from './nutrition-write.js';
import { parseUsdaFiles, type UsdaStagingRows } from './usda-layout.js';
import { withUsdaStagingLoadLock } from './usda-staging-lock.js';
import {
  buildUsdaTranslationPlan,
  type UsdaTranslationPlan,
} from './usda-plan.js';

const VERSION_MAX = 200;
const TRANSLATION_TIMEOUT_MS = 120_000;
const IMPORT_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface LoadUsdaStagingInput {
  /** Dataset label recorded on the import, such as "FoodData Central December 2025". */
  datasetVersion: string;
  /**
   * USDA CSV file names to file text. Required names are food.csv,
   * nutrient.csv, food_nutrient.csv, food_portion.csv, measure_unit.csv,
   * and food_category.csv. branded_food.csv is optional.
   */
  files: Readonly<Record<string, string>>;
  /**
   * Default false. Recorded on the import so a later bulk import can leave
   * staging in place after a failure when the operator asked to inspect it.
   */
  keepStaging?: boolean;
}

export interface TranslateUsdaOptions {
  /** Default false. Branded foods in staging are written only when this is true. */
  includeBranded?: boolean;
}

export interface NutritionImportRecord {
  id: string;
  source: NutritionImportSource;
  datasetVersion: string;
  loadedAt: Date;
  translationStatus: 'LOADING' | 'LOADED' | 'SUCCEEDED' | 'FAILED';
  translatedAt: Date | null;
  errorMessage: string | null;
  errorDetails: string | null;
  /** Null while raw staging rows for this import are still stored. */
  stagingPurgedAt: Date | null;
  /** Catalog rows from the last successful translation. Null until then. */
  foodCount: number | null;
  nutrientCount: number | null;
  portionCount: number | null;
  /** Staging rows removed when `stagingPurgedAt` was set. Null until a purge. */
  stagingRowCount: number | null;
}

export interface UsdaTranslationResult {
  import: NutritionImportRecord;
  foodCount: number;
  nutrientCount: number;
  portionCount: number;
}

/**
 * Loads USDA CSV text into staging and translates one import into the catalog.
 * It does not download files, start a job, or expose an HTTP route. Issue #22
 * calls these methods.
 */
@Injectable()
export class NutritionIngestionService {
  constructor(private readonly prisma: PrismaService) {}

  async getUsdaImport(importId: string): Promise<NutritionImportRecord> {
    const id = readImportId(importId);
    const existing = await this.prisma.nutritionImport.findUnique({
      where: { id },
    });
    if (existing === null) {
      throw new NutritionIngestionError(
        `Nutrition import ${id} was not found.`,
      );
    }
    return toImportRecord(existing);
  }

  async loadUsdaStaging(
    input: LoadUsdaStagingInput,
  ): Promise<NutritionImportRecord> {
    const datasetVersion = readDatasetVersion(input.datasetVersion);
    const rows = parseUsdaFiles(input.files);
    const created = await this.prisma.nutritionImport.create({
      data: {
        source: 'USDA_FDC',
        datasetVersion,
        loadedAt: new Date(),
        translationStatus: 'LOADING',
        keepStaging: input.keepStaging === true,
      },
    });
    try {
      return await withUsdaStagingLoadLock(created.id, async () => {
        const current = await this.prisma.nutritionImport.findUnique({
          where: { id: created.id },
        });
        if (current === null || current.translationStatus !== 'LOADING') {
          throw new NutritionIngestionError(
            `Nutrition import ${created.id} staging load was interrupted.`,
          );
        }
        await insertUsdaStaging(this.prisma, created.id, rows);
        const saved = await this.prisma.nutritionImport.update({
          where: { id: created.id },
          data: {
            translationStatus: 'LOADED',
            loadedAt: new Date(),
          },
        });
        return toImportRecord(saved);
      });
    } catch (error: unknown) {
      await discardIncompleteLoad(this.prisma, created.id, error);
      throw error;
    }
  }

  /**
   * Translate an import that is already in staging.
   * The CSV files are not read again. A failed plan writes no catalog rows.
   * Nutrient definitions are written first. Foods are then written in bounded
   * groups, each group in its own transaction with that group's nutrients and
   * portions. The import is marked SUCCEEDED only after every group is written.
   * Running it again updates the same foods, nutrients, and portions.
   */
  async translateUsdaImport(
    importId: string,
    options: TranslateUsdaOptions = {},
  ): Promise<UsdaTranslationResult> {
    const id = readImportId(importId);
    const existing = await this.prisma.nutritionImport.findUnique({
      where: { id },
    });
    if (existing === null) {
      throw new NutritionIngestionError(
        `Nutrition import ${id} was not found.`,
      );
    }
    if (existing.source !== 'USDA_FDC') {
      throw new NutritionIngestionError(
        `Nutrition import ${id} is ${existing.source}. The USDA translator cannot read it.`,
      );
    }
    if (existing.translationStatus === 'LOADING') {
      throw new NutritionIngestionError(
        `Nutrition import ${id} is still loading staging and cannot be translated.`,
      );
    }
    const includeBranded = options.includeBranded === true;
    try {
      const rows = await readStaging(this.prisma, id);
      const plan = buildUsdaTranslationPlan(rows, { includeBranded });
      const counts = countPlan(plan);
      const nutrientIds = await this.prisma.$transaction(
        async (tx) => writeUsdaNutrientDefinitions(tx, plan.nutrients),
        { timeout: TRANSLATION_TIMEOUT_MS },
      );
      for (const foods of usdaCatalogFoodGroups(plan.foods)) {
        await this.prisma.$transaction(
          async (tx) => {
            await writeUsdaFoodGroup(tx, foods, nutrientIds);
          },
          { timeout: TRANSLATION_TIMEOUT_MS },
        );
      }
      const saved = await this.prisma.nutritionImport.update({
        where: { id },
        data: {
          translationStatus: 'SUCCEEDED',
          translatedAt: new Date(),
          errorMessage: null,
          errorDetails: null,
          foodCount: counts.foodCount,
          nutrientCount: counts.nutrientCount,
          portionCount: counts.portionCount,
        },
      });
      return { import: toImportRecord(saved), ...counts };
    } catch (error: unknown) {
      await markFailed(this.prisma, id, error);
      throw error;
    }
  }
}

/** Dataset label stored on NutritionImport. Rejects blank and control characters. */
export function readUsdaDatasetVersion(value: string): string {
  return readDatasetVersion(value);
}

/** Import id used by translation, purge, and status. */
export function readNutritionImportId(value: string): string {
  return readImportId(value);
}

function readDatasetVersion(value: string): string {
  const trimmed = value.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > VERSION_MAX ||
    hasControlCharacter(trimmed)
  ) {
    throw new NutritionIngestionError(
      'Dataset version must be 1 to 200 characters without control characters.',
    );
  }
  return trimmed;
}

function readImportId(value: string): string {
  if (!IMPORT_ID.test(value)) {
    throw new NutritionIngestionError('Nutrition import id must be a UUID.');
  }
  return value.toLowerCase();
}

function toImportRecord(row: NutritionImport): NutritionImportRecord {
  if (!isNutritionImportSource(row.source)) {
    throw new NutritionIngestionError(
      `Nutrition import ${row.id} has an unknown source.`,
    );
  }
  if (
    row.translationStatus !== 'LOADING' &&
    row.translationStatus !== 'LOADED' &&
    row.translationStatus !== 'SUCCEEDED' &&
    row.translationStatus !== 'FAILED'
  ) {
    throw new NutritionIngestionError(
      `Nutrition import ${row.id} has an unknown translation status.`,
    );
  }
  return {
    id: row.id,
    source: row.source,
    datasetVersion: row.datasetVersion,
    loadedAt: row.loadedAt,
    translationStatus: row.translationStatus,
    translatedAt: row.translatedAt,
    errorMessage: row.errorMessage,
    errorDetails: row.errorDetails,
    stagingPurgedAt: row.stagingPurgedAt,
    foodCount: row.foodCount,
    nutrientCount: row.nutrientCount,
    portionCount: row.portionCount,
    stagingRowCount: row.stagingRowCount,
  };
}

async function readStaging(
  prisma: PrismaService,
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
    prisma.usdaFood.findMany({ where: { importId } }),
    prisma.usdaNutrient.findMany({ where: { importId } }),
    prisma.usdaFoodNutrient.findMany({ where: { importId } }),
    prisma.usdaFoodPortion.findMany({ where: { importId } }),
    prisma.usdaMeasureUnit.findMany({ where: { importId } }),
    prisma.usdaFoodCategory.findMany({ where: { importId } }),
    prisma.usdaBrandedFood.findMany({ where: { importId } }),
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

async function discardIncompleteLoad(
  prisma: PrismaService,
  importId: string,
  error: unknown,
): Promise<void> {
  const message =
    error instanceof Error ? error.message : 'USDA staging load failed.';
  try {
    await prisma.nutritionImport.delete({ where: { id: importId } });
  } catch (cleanupError: unknown) {
    const cleanupMessage =
      cleanupError instanceof Error ? cleanupError.message : 'unknown error';
    throw new NutritionIngestionError(
      `${message} The incomplete staging load could not be removed: ${cleanupMessage}`,
    );
  }
}

async function markFailed(
  prisma: PrismaService,
  importId: string,
  error: unknown,
): Promise<void> {
  const message =
    error instanceof Error ? error.message : 'USDA translation failed.';
  try {
    await prisma.nutritionImport.update({
      where: { id: importId },
      data: {
        translationStatus: 'FAILED',
        errorMessage: message.slice(0, 4000),
        errorDetails: message.slice(0, 8000),
      },
    });
  } catch (updateError: unknown) {
    const updateMessage =
      updateError instanceof Error ? updateError.message : 'unknown error';
    throw new NutritionIngestionError(
      `${message} The import record could not be marked failed: ${updateMessage}`,
    );
  }
}

function countPlan(plan: UsdaTranslationPlan): {
  foodCount: number;
  nutrientCount: number;
  portionCount: number;
} {
  return {
    foodCount: plan.foods.length,
    nutrientCount: plan.nutrients.length,
    portionCount: plan.foods.reduce(
      (total, food) => total + food.portions.length,
      0,
    ),
  };
}
