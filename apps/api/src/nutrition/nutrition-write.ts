import type {
  Prisma as PrismaTypes,
  PrismaClient,
} from '../generated/prisma/client.js';
import {
  isCatalogImportFoodSource,
  type CatalogImportFoodSource,
  type CatalogTranslationPlan,
  type CatalogWriteContext,
  type PlannedFood,
  type PlannedNutrient,
} from './catalog-plan.js';
import { writeImportedFoodGroup } from './food-catalog-write.js';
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
  context: CatalogWriteContext,
): Promise<void> {
  assertCatalogImportSource(source);
  await writeImportedFoodGroup(tx, source, foods, nutrientIds, context);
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
  context: CatalogWriteContext,
): Promise<void> {
  return writeCatalogFoodGroup(tx, 'USDA_FDC', foods, nutrientIds, context);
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
        WHERE kept."entityId" = extra."entityId"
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
