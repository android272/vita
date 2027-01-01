import {
  Prisma,
  type Prisma as PrismaTypes,
  type PrismaClient,
} from '../generated/prisma/client.js';
import {
  isCatalogImportFoodSource,
  type CatalogImportFoodSource,
  type CatalogTranslationPlan,
  type PlannedFood,
  type PlannedNutrient,
} from './catalog-plan.js';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';
import type { UsdaStagingRows } from './usda-layout.js';

/**
 * PostgreSQL allows 65535 bind parameters in one statement.
 * Stay under that so a large USDA batch cannot fail the write.
 */
export const USDA_WRITE_PARAM_BUDGET = 60_000;

/** Staging purge deletes this many rows per statement. */
export const USDA_PURGE_BATCH = 5_000;

/**
 * Foods written in one catalog transaction, with their nutrients and portions.
 * Sized so a group stays well under the translation timeout, including a
 * re-import that deletes the previous nutrients and portions first.
 */
export const USDA_CATALOG_FOOD_GROUP = 250;
export const CATALOG_FOOD_GROUP = USDA_CATALOG_FOOD_GROUP;

/**
 * Catalog child rows (nutrients plus portions) allowed in one food-group
 * transaction, in addition to the food-count cap. Each food still stays
 * with its own nutrients and portions.
 */
export const CATALOG_CHILD_ROW_GROUP = 5_000;

/** `in` lists stay well below the PostgreSQL parameter limit. */
const ID_CHUNK = 5_000;

type SqlClient = PrismaClient | PrismaTypes.TransactionClient;

export function usdaWriteChunkSize(columnCount: number): number {
  if (!Number.isInteger(columnCount) || columnCount < 1) {
    throw new NutritionIngestionError(
      'USDA write chunk size needs a positive column count.',
    );
  }
  return Math.max(1, Math.floor(USDA_WRITE_PARAM_BUDGET / columnCount));
}

export async function insertUsdaStaging(
  db: SqlClient,
  importId: string,
  rows: UsdaStagingRows,
): Promise<void> {
  await writeChunks(rows.foods, 8, (data) =>
    db.usdaFood.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
  await writeChunks(rows.nutrients, 6, (data) =>
    db.usdaNutrient.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
  await writeChunks(rows.foodNutrients, 12, (data) =>
    db.usdaFoodNutrient.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
  await writeChunks(rows.foodPortions, 13, (data) =>
    db.usdaFoodPortion.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
  await writeChunks(rows.measureUnits, 3, (data) =>
    db.usdaMeasureUnit.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
  await writeChunks(rows.foodCategories, 4, (data) =>
    db.usdaFoodCategory.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
  await writeChunks(rows.brandedFoods, 21, (data) =>
    db.usdaBrandedFood.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
}

export async function deleteUsdaStagingRows(
  db: SqlClient,
  importId: string,
): Promise<number> {
  const tables = [
    'UsdaFoodNutrient',
    'UsdaFoodPortion',
    'UsdaFood',
    'UsdaNutrient',
    'UsdaMeasureUnit',
    'UsdaFoodCategory',
    'UsdaBrandedFood',
    'UsdaSkippedFood',
  ] as const;
  let deleted = 0;
  for (const table of tables) {
    deleted += await deleteImportRows(db, table, importId);
  }
  return deleted;
}

/** Split planned foods into bounded catalog-write groups. */
export function catalogFoodGroups(
  foods: readonly PlannedFood[],
): PlannedFood[][] {
  const groups: PlannedFood[][] = [];
  let current: PlannedFood[] = [];
  let childRows = 0;
  for (const food of foods) {
    const nextChildren = food.nutrients.length + food.portions.length;
    if (
      current.length > 0 &&
      (current.length >= USDA_CATALOG_FOOD_GROUP ||
        childRows + nextChildren > CATALOG_CHILD_ROW_GROUP)
    ) {
      groups.push(current);
      current = [];
      childRows = 0;
    }
    current.push(food);
    childRows += nextChildren;
  }
  if (current.length > 0) {
    groups.push(current);
  }
  return groups;
}

/** Split planned foods into bounded catalog-write groups. */
export function usdaCatalogFoodGroups(
  foods: readonly PlannedFood[],
): PlannedFood[][] {
  return catalogFoodGroups(foods);
}

/**
 * Write and merge catalog nutrient definitions.
 * Call this in its own transaction before any food group is written.
 * USDA keeps the existing merge and metadata update. Another imported
 * source reuses a matching nutrient and fails if the unit conflicts.
 */
export async function writeCatalogNutrientDefinitions(
  tx: PrismaTypes.TransactionClient,
  source: CatalogImportFoodSource,
  nutrients: CatalogTranslationPlan['nutrients'],
): Promise<Map<string, string>> {
  assertCatalogImportSource(source);
  return upsertNutrients(tx, source, nutrients);
}

/**
 * Write and merge USDA catalog nutrient definitions.
 * Call this in its own transaction before any food group is written.
 */
export async function writeUsdaNutrientDefinitions(
  tx: PrismaTypes.TransactionClient,
  nutrients: CatalogTranslationPlan['nutrients'],
): Promise<Map<string, string>> {
  return writeCatalogNutrientDefinitions(tx, 'USDA_FDC', nutrients);
}

/**
 * Write one group of foods with all of their nutrients and portions.
 * The caller runs this inside one transaction so a food is never committed
 * without those rows, or with a mix of old and new values.
 * Foods are looked up by `(source, sourceId)`. USER foods and foods from
 * another imported source are not modified.
 */
export async function writeCatalogFoodGroup(
  tx: PrismaTypes.TransactionClient,
  source: CatalogImportFoodSource,
  foods: readonly PlannedFood[],
  nutrientIds: ReadonlyMap<string, string>,
): Promise<void> {
  assertCatalogImportSource(source);
  const foodIds = await upsertFoods(tx, source, foods);
  const nutrientRows: PrismaTypes.FoodNutrientCreateManyInput[] = [];
  const portionRows: PrismaTypes.FoodPortionCreateManyInput[] = [];
  for (const food of foods) {
    const foodId = foodIds.get(food.sourceId);
    if (foodId === undefined) {
      throw new NutritionIngestionError(
        `${source} food ${food.sourceId} was not saved.`,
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
  await writeChunks(nutrientRows, 3, (data) =>
    tx.foodNutrient.createMany({ data }),
  );
  await writeChunks(portionRows, 6, (data) =>
    tx.foodPortion.createMany({ data }),
  );
}

/**
 * Write one group of USDA foods with all of their nutrients and portions.
 * The caller runs this inside one transaction so a food is never committed
 * without those rows, or with a mix of old and new values.
 */
export async function writeUsdaFoodGroup(
  tx: PrismaTypes.TransactionClient,
  foods: readonly PlannedFood[],
  nutrientIds: ReadonlyMap<string, string>,
): Promise<void> {
  return writeCatalogFoodGroup(tx, 'USDA_FDC', foods, nutrientIds);
}

function assertCatalogImportSource(
  source: string,
): asserts source is CatalogImportFoodSource {
  if (!isCatalogImportFoodSource(source)) {
    throw new NutritionIngestionError(
      `Catalog writes cannot use food source ${source}.`,
    );
  }
}

async function upsertNutrients(
  tx: PrismaTypes.TransactionClient,
  source: CatalogImportFoodSource,
  planned: readonly PlannedNutrient[],
): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  if (planned.length === 0) {
    return ids;
  }
  if (source !== 'USDA_FDC') {
    return reuseOrCreateNutrients(tx, source, planned);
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
  await writeChunks(toCreate, 6, async (data) => {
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

/**
 * Reuse an existing nutrient when the code already exists.
 * A new source must not rename, overwrite, or merge that row.
 * A conflicting unit fails instead of overwriting.
 */
async function reuseOrCreateNutrients(
  tx: PrismaTypes.TransactionClient,
  source: CatalogImportFoodSource,
  planned: readonly PlannedNutrient[],
): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  const lookupCodes = [...new Set(planned.map((nutrient) => nutrient.code))];
  const existing = await tx.nutrient.findMany({
    where: { code: { in: lookupCodes } },
  });
  const byCode = new Map(existing.map((nutrient) => [nutrient.code, nutrient]));
  const toCreate: PlannedNutrient[] = [];
  for (const nutrient of planned) {
    const found = byCode.get(nutrient.code);
    if (found === undefined) {
      toCreate.push(nutrient);
      continue;
    }
    if (found.unit !== nutrient.unit) {
      throw new NutritionIngestionError(
        `Nutrient ${nutrient.code} is already defined as ${found.name} (${found.unit}). ${source} cannot write unit ${nutrient.unit}.`,
      );
    }
    ids.set(nutrient.code, found.id);
  }
  await writeChunks(toCreate, 6, async (data) => {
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
  tx: PrismaTypes.TransactionClient,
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
  tx: PrismaTypes.TransactionClient,
  survivorId: string,
  extraId: string,
): Promise<void> {
  await tx.$executeRaw`
    UPDATE "FoodNutrient" AS extra
    SET "nutrientId" = ${survivorId}::uuid
    WHERE extra."nutrientId" = ${extraId}::uuid
      AND NOT EXISTS (
        SELECT 1
        FROM "FoodNutrient" AS kept
        WHERE kept."foodId" = extra."foodId"
          AND kept."nutrientId" = ${survivorId}::uuid
      )
  `;
  await tx.foodNutrient.deleteMany({ where: { nutrientId: extraId } });
  await tx.$executeRaw`
    UPDATE "LinkedFoodNutrient" AS extra
    SET "nutrientId" = ${survivorId}::uuid
    WHERE extra."nutrientId" = ${extraId}::uuid
      AND NOT EXISTS (
        SELECT 1
        FROM "LinkedFoodNutrient" AS kept
        WHERE kept."linkedFoodId" = extra."linkedFoodId"
          AND kept."nutrientId" = ${survivorId}::uuid
      )
  `;
  await tx.linkedFoodNutrient.deleteMany({ where: { nutrientId: extraId } });
  await tx.nutrient.delete({ where: { id: extraId } });
}

async function upsertFoods(
  tx: PrismaTypes.TransactionClient,
  source: CatalogImportFoodSource,
  foods: readonly PlannedFood[],
): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  if (foods.length === 0) {
    return ids;
  }
  const existing = await findExistingFoods(tx, source, foods);
  const existingIds = new Map(existing.map((food) => [food.sourceId, food.id]));
  const updates: {
    id: string;
    name: string;
    description: string | null;
    category: string | null;
    brand: string | null;
    sourceDataset: string | null;
  }[] = [];
  for (const food of foods) {
    const id = existingIds.get(food.sourceId);
    if (id === undefined) {
      continue;
    }
    updates.push({
      id,
      name: food.name,
      description: plannedFoodDescription(food),
      category: food.category,
      brand: food.brand,
      sourceDataset: food.sourceDataset ?? null,
    });
    ids.set(food.sourceId, id);
  }
  await updateExistingFoods(tx, updates);
  await deleteFoodNutrientsAndPortions(
    tx,
    updates.map((food) => food.id),
  );
  const createdFoods = foods.filter((food) => !ids.has(food.sourceId));
  await writeChunks(createdFoods, 9, async (data) => {
    const created = await tx.food.createManyAndReturn({
      data: data.map((food) => ({
        name: food.name,
        description: plannedFoodDescription(food),
        source,
        sourceId: food.sourceId,
        category: food.category,
        brand: food.brand,
        sourceDataset: food.sourceDataset ?? null,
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

function plannedFoodDescription(food: PlannedFood): string | null {
  return food.description ?? null;
}

async function findExistingFoods(
  tx: PrismaTypes.TransactionClient,
  source: CatalogImportFoodSource,
  foods: readonly PlannedFood[],
): Promise<{ id: string; sourceId: string }[]> {
  const found: { id: string; sourceId: string }[] = [];
  const sourceIds = foods.map((food) => food.sourceId);
  for (let index = 0; index < sourceIds.length; index += ID_CHUNK) {
    const chunk = sourceIds.slice(index, index + ID_CHUNK);
    const rows = await tx.food.findMany({
      where: {
        source,
        sourceId: { in: chunk },
      },
      select: { id: true, sourceId: true },
    });
    found.push(...rows);
  }
  return found;
}

async function updateExistingFoods(
  tx: PrismaTypes.TransactionClient,
  foods: readonly {
    id: string;
    name: string;
    description: string | null;
    category: string | null;
    brand: string | null;
    sourceDataset: string | null;
  }[],
): Promise<void> {
  await writeChunks(foods, 6, async (chunk) => {
    const values = Prisma.join(
      chunk.map(
        (food) =>
          Prisma.sql`(${food.id}::uuid, ${food.name}::text, ${food.description}::text, ${food.category}::text, ${food.brand}::text, ${food.sourceDataset}::text)`,
      ),
    );
    await tx.$executeRaw`
      UPDATE "Food" AS food
      SET
        "name" = data.name,
        "description" = data.description,
        "category" = data.category,
        "brand" = data.brand,
        "sourceDataset" = data.source_dataset,
        "householdId" = NULL,
        "createdById" = NULL,
        "deletedAt" = NULL,
        "updatedAt" = NOW()
      FROM (VALUES ${values}) AS data(id, name, description, category, brand, source_dataset)
      WHERE food.id = data.id
    `;
  });
}

async function deleteFoodNutrientsAndPortions(
  tx: PrismaTypes.TransactionClient,
  foodIds: readonly string[],
): Promise<void> {
  for (let index = 0; index < foodIds.length; index += ID_CHUNK) {
    const chunk = foodIds.slice(index, index + ID_CHUNK);
    await tx.foodNutrient.deleteMany({ where: { foodId: { in: chunk } } });
    await tx.foodPortion.deleteMany({ where: { foodId: { in: chunk } } });
  }
}

async function deleteImportRows(
  db: SqlClient,
  table:
    | 'UsdaFoodNutrient'
    | 'UsdaFoodPortion'
    | 'UsdaFood'
    | 'UsdaNutrient'
    | 'UsdaMeasureUnit'
    | 'UsdaFoodCategory'
    | 'UsdaBrandedFood'
    | 'UsdaSkippedFood',
  importId: string,
): Promise<number> {
  let deleted = 0;
  for (;;) {
    const count = await deleteImportBatch(db, table, importId);
    deleted += count;
    if (count < USDA_PURGE_BATCH) {
      return deleted;
    }
  }
}

async function deleteImportBatch(
  db: SqlClient,
  table:
    | 'UsdaFoodNutrient'
    | 'UsdaFoodPortion'
    | 'UsdaFood'
    | 'UsdaNutrient'
    | 'UsdaMeasureUnit'
    | 'UsdaFoodCategory'
    | 'UsdaBrandedFood'
    | 'UsdaSkippedFood',
  importId: string,
): Promise<number> {
  switch (table) {
    case 'UsdaFoodNutrient':
      return db.$executeRaw`
        WITH doomed AS (
          SELECT id FROM "UsdaFoodNutrient"
          WHERE "importId" = ${importId}::uuid
          LIMIT ${USDA_PURGE_BATCH}
        )
        DELETE FROM "UsdaFoodNutrient" AS staging
        USING doomed
        WHERE staging.id = doomed.id
      `;
    case 'UsdaFoodPortion':
      return db.$executeRaw`
        WITH doomed AS (
          SELECT id FROM "UsdaFoodPortion"
          WHERE "importId" = ${importId}::uuid
          LIMIT ${USDA_PURGE_BATCH}
        )
        DELETE FROM "UsdaFoodPortion" AS staging
        USING doomed
        WHERE staging.id = doomed.id
      `;
    case 'UsdaFood':
      return db.$executeRaw`
        WITH doomed AS (
          SELECT id FROM "UsdaFood"
          WHERE "importId" = ${importId}::uuid
          LIMIT ${USDA_PURGE_BATCH}
        )
        DELETE FROM "UsdaFood" AS staging
        USING doomed
        WHERE staging.id = doomed.id
      `;
    case 'UsdaNutrient':
      return db.$executeRaw`
        WITH doomed AS (
          SELECT id FROM "UsdaNutrient"
          WHERE "importId" = ${importId}::uuid
          LIMIT ${USDA_PURGE_BATCH}
        )
        DELETE FROM "UsdaNutrient" AS staging
        USING doomed
        WHERE staging.id = doomed.id
      `;
    case 'UsdaMeasureUnit':
      return db.$executeRaw`
        WITH doomed AS (
          SELECT id FROM "UsdaMeasureUnit"
          WHERE "importId" = ${importId}::uuid
          LIMIT ${USDA_PURGE_BATCH}
        )
        DELETE FROM "UsdaMeasureUnit" AS staging
        USING doomed
        WHERE staging.id = doomed.id
      `;
    case 'UsdaFoodCategory':
      return db.$executeRaw`
        WITH doomed AS (
          SELECT id FROM "UsdaFoodCategory"
          WHERE "importId" = ${importId}::uuid
          LIMIT ${USDA_PURGE_BATCH}
        )
        DELETE FROM "UsdaFoodCategory" AS staging
        USING doomed
        WHERE staging.id = doomed.id
      `;
    case 'UsdaBrandedFood':
      return db.$executeRaw`
        WITH doomed AS (
          SELECT id FROM "UsdaBrandedFood"
          WHERE "importId" = ${importId}::uuid
          LIMIT ${USDA_PURGE_BATCH}
        )
        DELETE FROM "UsdaBrandedFood" AS staging
        USING doomed
        WHERE staging.id = doomed.id
      `;
    case 'UsdaSkippedFood':
      return db.$executeRaw`
        WITH doomed AS (
          SELECT id FROM "UsdaSkippedFood"
          WHERE "importId" = ${importId}::uuid
          LIMIT ${USDA_PURGE_BATCH}
        )
        DELETE FROM "UsdaSkippedFood" AS staging
        USING doomed
        WHERE staging.id = doomed.id
      `;
  }
}

async function writeChunks<T>(
  rows: readonly T[],
  columnCount: number,
  write: (chunk: T[]) => Promise<unknown>,
): Promise<void> {
  const size = usdaWriteChunkSize(columnCount);
  for (let index = 0; index < rows.length; index += size) {
    await write(rows.slice(index, index + size));
  }
}
