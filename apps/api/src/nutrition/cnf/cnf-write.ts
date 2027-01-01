import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { USDA_PURGE_BATCH, usdaWriteChunkSize } from '../nutrition-write.js';
import type { CnfStagingRows } from './cnf-layout.js';

type SqlClient = PrismaClient | Prisma.TransactionClient;

export async function insertCnfStaging(
  db: SqlClient,
  importId: string,
  rows: CnfStagingRows,
): Promise<void> {
  await writeChunks(rows.foods, 14, (data) =>
    db.cnfFood.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
  await writeChunks(rows.foodGroups, 4, (data) =>
    db.cnfFoodGroup.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
  await writeChunks(rows.nutrients, 8, (data) =>
    db.cnfNutrient.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
  await writeChunks(rows.nutrientAmounts, 8, (data) =>
    db.cnfNutrientAmount.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
  await writeChunks(rows.measureWeights, 6, (data) =>
    db.cnfMeasureWeightConversion.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
  await writeChunks(rows.measureTypes, 4, (data) =>
    db.cnfMeasureType.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
  await writeChunks(rows.measureNames, 4, (data) =>
    db.cnfMeasureName.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
}

export async function deleteCnfStagingRows(
  db: SqlClient,
  importId: string,
): Promise<number> {
  const tables = [
    'CnfNutrientAmount',
    'CnfMeasureWeightConversion',
    'CnfFood',
    'CnfNutrient',
    'CnfFoodGroup',
    'CnfMeasureType',
    'CnfMeasureName',
  ] as const;
  let deleted = 0;
  for (const table of tables) {
    deleted += await deleteImportRows(db, table, importId);
  }
  return deleted;
}

async function deleteImportRows(
  db: SqlClient,
  table:
    | 'CnfNutrientAmount'
    | 'CnfMeasureWeightConversion'
    | 'CnfFood'
    | 'CnfNutrient'
    | 'CnfFoodGroup'
    | 'CnfMeasureType'
    | 'CnfMeasureName',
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
    | 'CnfNutrientAmount'
    | 'CnfMeasureWeightConversion'
    | 'CnfFood'
    | 'CnfNutrient'
    | 'CnfFoodGroup'
    | 'CnfMeasureType'
    | 'CnfMeasureName',
  importId: string,
): Promise<number> {
  switch (table) {
    case 'CnfNutrientAmount':
      return db.$executeRaw`
        WITH doomed AS (
          SELECT id FROM "CnfNutrientAmount"
          WHERE "importId" = ${importId}::uuid
          LIMIT ${USDA_PURGE_BATCH}
        )
        DELETE FROM "CnfNutrientAmount" AS staging
        USING doomed
        WHERE staging.id = doomed.id
      `;
    case 'CnfMeasureWeightConversion':
      return db.$executeRaw`
        WITH doomed AS (
          SELECT id FROM "CnfMeasureWeightConversion"
          WHERE "importId" = ${importId}::uuid
          LIMIT ${USDA_PURGE_BATCH}
        )
        DELETE FROM "CnfMeasureWeightConversion" AS staging
        USING doomed
        WHERE staging.id = doomed.id
      `;
    case 'CnfFood':
      return db.$executeRaw`
        WITH doomed AS (
          SELECT id FROM "CnfFood"
          WHERE "importId" = ${importId}::uuid
          LIMIT ${USDA_PURGE_BATCH}
        )
        DELETE FROM "CnfFood" AS staging
        USING doomed
        WHERE staging.id = doomed.id
      `;
    case 'CnfNutrient':
      return db.$executeRaw`
        WITH doomed AS (
          SELECT id FROM "CnfNutrient"
          WHERE "importId" = ${importId}::uuid
          LIMIT ${USDA_PURGE_BATCH}
        )
        DELETE FROM "CnfNutrient" AS staging
        USING doomed
        WHERE staging.id = doomed.id
      `;
    case 'CnfFoodGroup':
      return db.$executeRaw`
        WITH doomed AS (
          SELECT id FROM "CnfFoodGroup"
          WHERE "importId" = ${importId}::uuid
          LIMIT ${USDA_PURGE_BATCH}
        )
        DELETE FROM "CnfFoodGroup" AS staging
        USING doomed
        WHERE staging.id = doomed.id
      `;
    case 'CnfMeasureType':
      return db.$executeRaw`
        WITH doomed AS (
          SELECT id FROM "CnfMeasureType"
          WHERE "importId" = ${importId}::uuid
          LIMIT ${USDA_PURGE_BATCH}
        )
        DELETE FROM "CnfMeasureType" AS staging
        USING doomed
        WHERE staging.id = doomed.id
      `;
    case 'CnfMeasureName':
      return db.$executeRaw`
        WITH doomed AS (
          SELECT id FROM "CnfMeasureName"
          WHERE "importId" = ${importId}::uuid
          LIMIT ${USDA_PURGE_BATCH}
        )
        DELETE FROM "CnfMeasureName" AS staging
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
