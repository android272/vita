import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { NutritionImport } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hasControlCharacter } from '../repository/plain-text.js';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';
import { parseUsdaFiles, type UsdaStagingRows } from './usda-layout.js';
import {
  buildUsdaTranslationPlan,
  type PlannedFood,
  type PlannedNutrient,
  type UsdaTranslationPlan,
} from './usda-plan.js';

const VERSION_MAX = 200;
const WRITE_CHUNK = 500;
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
}

export interface TranslateUsdaOptions {
  /** Default false. Branded foods in staging are written only when this is true. */
  includeBranded?: boolean;
}

export interface NutritionImportRecord {
  id: string;
  source: 'USDA_FDC';
  datasetVersion: string;
  loadedAt: Date;
  translationStatus: 'LOADED' | 'SUCCEEDED' | 'FAILED';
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
    const created = await this.prisma.$transaction(
      async (tx) => {
        const imported = await tx.nutritionImport.create({
          data: {
            source: 'USDA_FDC',
            datasetVersion,
            loadedAt: new Date(),
            translationStatus: 'LOADED',
          },
        });
        await insertStaging(tx, imported.id, rows);
        return imported;
      },
      { timeout: TRANSLATION_TIMEOUT_MS },
    );
    return toImportRecord(created);
  }

  /**
   * Translate an import that is already in staging.
   * The CSV files are not read again. A failed plan writes no food rows.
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
    const includeBranded = options.includeBranded === true;
    try {
      const rows = await readStaging(this.prisma, id);
      const plan = buildUsdaTranslationPlan(rows, { includeBranded });
      const counts = countPlan(plan);
      const saved = await this.prisma.$transaction(
        async (tx) => {
          await writePlan(tx, plan);
          return tx.nutritionImport.update({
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
        },
        { timeout: TRANSLATION_TIMEOUT_MS },
      );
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
  if (row.source !== 'USDA_FDC') {
    throw new NutritionIngestionError(
      `Nutrition import ${row.id} is ${row.source}. The USDA translator cannot read it.`,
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

async function insertStaging(
  tx: Prisma.TransactionClient,
  importId: string,
  rows: UsdaStagingRows,
): Promise<void> {
  await createChunks(rows.foods, (data) =>
    tx.usdaFood.createMany({ data: data.map((row) => ({ ...row, importId })) }),
  );
  await createChunks(rows.nutrients, (data) =>
    tx.usdaNutrient.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
  await createChunks(rows.foodNutrients, (data) =>
    tx.usdaFoodNutrient.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
  await createChunks(rows.foodPortions, (data) =>
    tx.usdaFoodPortion.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
  await createChunks(rows.measureUnits, (data) =>
    tx.usdaMeasureUnit.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
  await createChunks(rows.foodCategories, (data) =>
    tx.usdaFoodCategory.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
  await createChunks(rows.brandedFoods, (data) =>
    tx.usdaBrandedFood.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
}

async function writePlan(
  tx: Prisma.TransactionClient,
  plan: UsdaTranslationPlan,
): Promise<void> {
  const nutrientIds = await upsertNutrients(tx, plan.nutrients);
  const foodIds = await upsertFoods(tx, plan.foods);
  const nutrientRows: Prisma.FoodNutrientCreateManyInput[] = [];
  const portionRows: Prisma.FoodPortionCreateManyInput[] = [];
  for (const food of plan.foods) {
    const foodId = foodIds.get(food.sourceId);
    if (foodId === undefined) {
      throw new NutritionIngestionError(
        `USDA food ${food.sourceId} was not saved.`,
      );
    }
    for (const nutrient of food.nutrients) {
      const nutrientId = nutrientIds.get(nutrient.code);
      if (nutrientId === undefined) {
        throw new NutritionIngestionError(
          `Nutrient ${nutrient.code} was not saved.`,
        );
      }
      nutrientRows.push({
        foodId,
        nutrientId,
        amountPer100g: nutrient.amountPer100g,
      });
    }
    for (const portion of food.portions) {
      portionRows.push({
        foodId,
        position: portion.position,
        description: portion.description,
        gramWeight: portion.gramWeight,
        volumeAmount: portion.volumeAmount,
        volumeUnit: portion.volumeUnit,
      });
    }
  }
  await createChunks(nutrientRows, (data) =>
    tx.foodNutrient.createMany({ data }),
  );
  await createChunks(portionRows, (data) =>
    tx.foodPortion.createMany({ data }),
  );
}

async function upsertNutrients(
  tx: Prisma.TransactionClient,
  planned: readonly PlannedNutrient[],
): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  if (planned.length === 0) {
    return ids;
  }
  const lookupCodes = [
    ...new Set(
      planned.flatMap((nutrient) => [nutrient.code, ...nutrient.legacyCodes]),
    ),
  ];
  const existing = await tx.nutrient.findMany({
    where: { code: { in: lookupCodes } },
  });
  const byCode = new Map(
    existing.map((nutrient) => [
      nutrient.code,
      { id: nutrient.id, code: nutrient.code },
    ]),
  );
  const toCreate: PlannedNutrient[] = [];
  for (const nutrient of planned) {
    const survivor = await resolveNutrientRow(tx, nutrient, byCode);
    if (survivor === undefined) {
      toCreate.push(nutrient);
      continue;
    }
    await tx.nutrient.update({
      where: { id: survivor.id },
      data: nutrientWrite(nutrient),
    });
    ids.set(nutrient.code, survivor.id);
    byCode.delete(survivor.code);
    byCode.set(nutrient.code, { ...survivor, code: nutrient.code });
  }
  await createChunks(toCreate, async (data) => {
    const created = await tx.nutrient.createManyAndReturn({
      data: data.map((nutrient) => nutrientWrite(nutrient)),
      select: { id: true, code: true },
    });
    for (const nutrient of created) {
      ids.set(nutrient.code, nutrient.id);
    }
  });
  return ids;
}

function nutrientWrite(nutrient: PlannedNutrient): {
  code: string;
  name: string;
  unit: string;
  displayTier: PlannedNutrient['displayTier'];
  parentCode: string | null;
  displayOrder: number;
} {
  return {
    code: nutrient.code,
    name: nutrient.name,
    unit: nutrient.unit,
    displayTier: nutrient.displayTier,
    parentCode: nutrient.parentCode,
    displayOrder: nutrient.displayOrder,
  };
}

async function resolveNutrientRow(
  tx: Prisma.TransactionClient,
  nutrient: PlannedNutrient,
  byCode: Map<
    string,
    {
      id: string;
      code: string;
    }
  >,
): Promise<{ id: string; code: string } | undefined> {
  const matches: { id: string; code: string }[] = [];
  const canonical = byCode.get(nutrient.code);
  if (canonical !== undefined) {
    matches.push(canonical);
  }
  for (const legacy of nutrient.legacyCodes) {
    if (legacy === nutrient.code) {
      continue;
    }
    const found = byCode.get(legacy);
    if (found !== undefined && !matches.some((row) => row.id === found.id)) {
      matches.push(found);
    }
  }
  if (matches.length === 0) {
    return undefined;
  }
  const survivor = matches[0];
  if (survivor === undefined) {
    return undefined;
  }
  for (const extra of matches.slice(1)) {
    await mergeNutrientRows(tx, survivor.id, extra.id);
    byCode.delete(extra.code);
  }
  return survivor;
}

async function mergeNutrientRows(
  tx: Prisma.TransactionClient,
  survivorId: string,
  extraId: string,
): Promise<void> {
  const extras = await tx.foodNutrient.findMany({
    where: { nutrientId: extraId },
  });
  for (const row of extras) {
    const existing = await tx.foodNutrient.findUnique({
      where: {
        foodId_nutrientId: { foodId: row.foodId, nutrientId: survivorId },
      },
    });
    if (existing === null) {
      await tx.foodNutrient.update({
        where: { id: row.id },
        data: { nutrientId: survivorId },
      });
    } else {
      await tx.foodNutrient.delete({ where: { id: row.id } });
    }
  }
  await tx.nutrient.delete({ where: { id: extraId } });
}

async function upsertFoods(
  tx: Prisma.TransactionClient,
  foods: readonly PlannedFood[],
): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  if (foods.length === 0) {
    return ids;
  }
  const existing = await tx.food.findMany({
    where: {
      source: 'USDA_FDC',
      sourceId: { in: foods.map((food) => food.sourceId) },
    },
    select: { id: true, sourceId: true },
  });
  const existingIds = new Map(existing.map((food) => [food.sourceId, food.id]));
  for (const food of foods) {
    const id = existingIds.get(food.sourceId);
    if (id === undefined) {
      continue;
    }
    await tx.food.update({
      where: { id },
      data: {
        name: food.name,
        description: null,
        category: food.category,
        brand: food.brand,
        householdId: null,
        createdById: null,
        deletedAt: null,
      },
    });
    await tx.foodNutrient.deleteMany({ where: { foodId: id } });
    await tx.foodPortion.deleteMany({ where: { foodId: id } });
    ids.set(food.sourceId, id);
  }
  const createdFoods = foods.filter((food) => !ids.has(food.sourceId));
  await createChunks(createdFoods, async (data) => {
    const created = await tx.food.createManyAndReturn({
      data: data.map((food) => ({
        name: food.name,
        description: null,
        source: 'USDA_FDC' as const,
        sourceId: food.sourceId,
        category: food.category,
        brand: food.brand,
        householdId: null,
        createdById: null,
      })),
      select: { id: true, sourceId: true },
    });
    for (const food of created) {
      ids.set(food.sourceId, food.id);
    }
  });
  return ids;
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

async function createChunks<T>(
  rows: readonly T[],
  write: (chunk: T[]) => Promise<unknown>,
): Promise<void> {
  for (let index = 0; index < rows.length; index += WRITE_CHUNK) {
    await write(rows.slice(index, index + WRITE_CHUNK));
  }
}
