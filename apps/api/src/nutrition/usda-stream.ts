import { access } from 'node:fs/promises';
import { join } from 'node:path';
import type { PlannedNutrient } from './catalog-plan.js';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';
import {
  batchReferenceRecords,
  csvRecordBytes,
} from '../reference-data/pipeline/reference-record-batch.js';
import { streamReferenceCsvRecords } from '../reference-data/pipeline/reference-csv-stream.js';
import { referenceFileSize } from '../reference-data/pipeline/reference-file-stream.js';
import type {
  ReferenceSqlClient,
  ReferenceStreamCounters,
  ReferenceStreamHooks,
} from '../reference-data/pipeline/reference-source-adapter.js';
const USDA_FOUNDATION_ID_LIMIT = 50_000;
const USDA_LOOKUP_CATEGORY_LIMIT = 10_000;
const USDA_LOOKUP_MEASURE_LIMIT = 10_000;
const USDA_LOOKUP_NUTRIENT_LIMIT = 10_000;
import { usdaWriteChunkSize } from './nutrition-write.js';
import {
  indexUsdaColumns,
  parseUsdaBrandedFoodRow,
  parseUsdaFoodCategoryRow,
  parseUsdaFoodNutrientRow,
  parseUsdaFoodPortionRow,
  parseUsdaFoodRow,
  parseUsdaMeasureUnitRow,
  parseUsdaNutrientRow,
  usdaCsvCell,
  USDA_OPTIONAL_FILES,
  USDA_REQUIRED_FILES,
  type UsdaBrandedFoodRow,
  type UsdaColumnIndex,
  type UsdaFoodNutrientRow,
  type UsdaFoodPortionRow,
  type UsdaFoodRow,
} from './usda-layout.js';
import {
  USDA_BRANDED_DATA_TYPE,
  USDA_DEFAULT_DATA_TYPES,
  USDA_KNOWN_DATA_TYPES,
  finalizeUsdaNutrientPlans,
  translateUsdaFoodGroup,
  type UsdaTranslationLookups,
} from './usda-plan.js';
import { UsdaBrandedOnlyDatasetError } from './usda-files.js';
import {
  emptyInspection,
  type ReferenceAdapterInspection,
} from '../reference-data/pipeline/reference-import-report.js';
import { emptyNutritionSourceCounts } from './nutrition-source-counts.js';
import {
  addUsdaSkip,
  inspectUsdaTranslation,
  usdaSkipReason,
} from './usda-import-report.js';
import type { ReferenceImportEntityType } from '@vita/types';

const BRANDED_FILE = USDA_OPTIONAL_FILES[0];
const FOUNDATION_FOOD_FILE = 'foundation_food.csv';
const USDA_UNPUBLISHED_DATA_TYPES = new Set<string>(
  USDA_KNOWN_DATA_TYPES.filter(
    (dataType) =>
      dataType !== USDA_BRANDED_DATA_TYPE &&
      !USDA_DEFAULT_DATA_TYPES.some((published) => published === dataType),
  ),
);

export interface UsdaInspectResult {
  skippedBrandedFoods: number;
  totalBytes: number;
}

export async function inspectUsdaDirectory(
  directory: string,
  includeBranded: boolean,
): Promise<UsdaInspectResult> {
  await requireUsdaFiles(directory);
  const foodPath = await resolveUsdaFile(directory, 'food.csv');
  let branded = 0;
  let rows = 0;
  let headers: UsdaColumnIndex | null = null;
  let dataTypeIndex = -1;
  let fdcIndex = -1;
  for await (const record of streamReferenceCsvRecords(foodPath, {
    fileName: 'food.csv',
  })) {
    if (record.recordNumber === 1) {
      headers = indexUsdaColumns('food.csv', record.fields);
      dataTypeIndex = record.fields.findIndex(
        (header) => header.trim() === 'data_type',
      );
      fdcIndex = record.fields.findIndex(
        (header) => header.trim() === 'fdc_id',
      );
      continue;
    }
    rows += 1;
    const dataType = (record.fields[dataTypeIndex] ?? '').trim();
    const id = (record.fields[fdcIndex] ?? '').trim();
    if (dataType === USDA_BRANDED_DATA_TYPE && id !== '') {
      branded += 1;
    }
  }
  if (headers === null) {
    throw new NutritionIngestionError('The CSV has no header row.');
  }
  if (!includeBranded && branded > 0 && branded === rows) {
    throw new UsdaBrandedOnlyDatasetError(directory);
  }
  return {
    skippedBrandedFoods: includeBranded ? 0 : branded,
    totalBytes: await usdaDirectoryBytes(directory, includeBranded),
  };
}

export async function stageUsdaDirectory(
  db: ReferenceSqlClient,
  importId: string,
  directory: string,
  includeBranded: boolean,
  hooks: ReferenceStreamHooks,
): Promise<{
  counters: ReferenceStreamCounters;
  inspection: ReferenceAdapterInspection;
}> {
  await requireUsdaFiles(directory);
  const totalBytes = await usdaDirectoryBytes(directory, includeBranded);
  const counters: ReferenceStreamCounters = {
    processedRows: 0,
    processedBytes: 0,
    totalBytes,
  };
  const inspection = emptyInspection();
  const report = async (): Promise<void> => {
    await hooks.onProgress?.(counters);
  };

  const activeFoundationIds = await readActiveFoundationIds(
    directory,
    counters,
    report,
  );
  await stageFoods(
    db,
    importId,
    directory,
    includeBranded,
    activeFoundationIds,
    counters,
    report,
    inspection,
    includeBranded,
  );
  await stageSimpleFile(
    db,
    importId,
    directory,
    'nutrient.csv',
    counters,
    report,
    async (columns, rows) => {
      await insertNutrients(db, importId, rows, columns);
    },
  );
  await stageSimpleFile(
    db,
    importId,
    directory,
    'measure_unit.csv',
    counters,
    report,
    async (columns, rows) => {
      await insertMeasures(db, importId, rows, columns);
    },
  );
  await stageSimpleFile(
    db,
    importId,
    directory,
    'food_category.csv',
    counters,
    report,
    async (columns, rows) => {
      await insertCategories(db, importId, rows, columns);
    },
  );
  await stageRelatedFile(
    db,
    importId,
    directory,
    'food_nutrient.csv',
    false,
    counters,
    report,
    inspection,
  );
  await stageRelatedFile(
    db,
    importId,
    directory,
    'food_portion.csv',
    true,
    counters,
    report,
    inspection,
  );
  if (await usdaFileExists(directory, BRANDED_FILE)) {
    if (includeBranded) {
      await stageSimpleFile(
        db,
        importId,
        directory,
        BRANDED_FILE,
        counters,
        report,
        async (columns, rows) => {
          await insertBranded(db, importId, rows, columns);
        },
      );
    } else {
      await skipBrandedFile(directory, counters, report, inspection);
    }
  }
  await db.usdaSkippedFood.deleteMany({ where: { importId } });
  await report();
  return { counters, inspection };
}

export async function loadUsdaLookups(
  db: ReferenceSqlClient,
  importId: string,
): Promise<UsdaTranslationLookups> {
  const nutrients = await db.usdaNutrient.findMany({ where: { importId } });
  const foodCategories = await db.usdaFoodCategory.findMany({
    where: { importId },
  });
  const measureUnits = await db.usdaMeasureUnit.findMany({
    where: { importId },
  });
  assertLookupLimit(
    'nutrient.csv',
    nutrients.length,
    USDA_LOOKUP_NUTRIENT_LIMIT,
  );
  assertLookupLimit(
    'food_category.csv',
    foodCategories.length,
    USDA_LOOKUP_CATEGORY_LIMIT,
  );
  assertLookupLimit(
    'measure_unit.csv',
    measureUnits.length,
    USDA_LOOKUP_MEASURE_LIMIT,
  );
  return { nutrients, foodCategories, measureUnits };
}

export async function countUsdaStagingFoods(
  db: ReferenceSqlClient,
  importId: string,
): Promise<number> {
  return db.usdaFood.count({ where: { importId } });
}

export async function readUsdaStagingGroup(
  db: ReferenceSqlClient,
  importId: string,
  offset: number,
  limit: number,
): Promise<{
  foods: UsdaFoodRow[];
  foodNutrients: UsdaFoodNutrientRow[];
  foodPortions: UsdaFoodPortionRow[];
  brandedFoods: UsdaBrandedFoodRow[];
}> {
  const foods = await db.usdaFood.findMany({
    where: { importId },
    orderBy: [{ createdAt: 'asc' }, { fdcId: 'asc' }],
    skip: offset,
    take: limit,
  });
  const fdcIds = foods.map((food) => food.fdcId);
  if (fdcIds.length === 0) {
    return { foods, foodNutrients: [], foodPortions: [], brandedFoods: [] };
  }
  const [foodNutrients, foodPortions, brandedFoods] = await Promise.all([
    db.usdaFoodNutrient.findMany({
      where: { importId, fdcId: { in: fdcIds } },
    }),
    db.usdaFoodPortion.findMany({
      where: { importId, fdcId: { in: fdcIds } },
    }),
    db.usdaBrandedFood.findMany({
      where: { importId, fdcId: { in: fdcIds } },
    }),
  ]);
  return { foods, foodNutrients, foodPortions, brandedFoods };
}

export async function validateUsdaStaging(
  db: ReferenceSqlClient,
  importId: string,
): Promise<void> {
  const missingNutrient = await db.$queryRaw<
    { usdaId: string; fdcId: string }[]
  >`
    SELECT n."usdaId", n."fdcId"
    FROM "UsdaFoodNutrient" AS n
    WHERE n."importId" = ${importId}::uuid
      AND NOT EXISTS (
        SELECT 1 FROM "UsdaFood" AS f
        WHERE f."importId" = n."importId" AND f."fdcId" = n."fdcId"
      )
    ORDER BY n."usdaId"
    LIMIT 1
  `;
  if (missingNutrient[0] !== undefined) {
    throw new NutritionIngestionError(
      `USDA food_nutrient.csv row ${missingNutrient[0].usdaId} references fdc_id "${missingNutrient[0].fdcId}", which is not in food.csv.`,
    );
  }
  const missingPortion = await db.$queryRaw<
    { usdaId: string; fdcId: string }[]
  >`
    SELECT p."usdaId", p."fdcId"
    FROM "UsdaFoodPortion" AS p
    WHERE p."importId" = ${importId}::uuid
      AND NOT EXISTS (
        SELECT 1 FROM "UsdaFood" AS f
        WHERE f."importId" = p."importId" AND f."fdcId" = p."fdcId"
      )
    ORDER BY p."usdaId"
    LIMIT 1
  `;
  if (missingPortion[0] !== undefined) {
    throw new NutritionIngestionError(
      `USDA food_portion.csv row ${missingPortion[0].usdaId} references fdc_id "${missingPortion[0].fdcId}", which is not in food.csv.`,
    );
  }
  const missingBranded = await db.$queryRaw<{ fdcId: string }[]>`
    SELECT b."fdcId"
    FROM "UsdaBrandedFood" AS b
    WHERE b."importId" = ${importId}::uuid
      AND NOT EXISTS (
        SELECT 1 FROM "UsdaFood" AS f
        WHERE f."importId" = b."importId" AND f."fdcId" = b."fdcId"
      )
    ORDER BY b."fdcId"
    LIMIT 1
  `;
  if (missingBranded[0] !== undefined) {
    throw new NutritionIngestionError(
      `USDA branded_food.csv fdc_id "${missingBranded[0].fdcId}" is not in food.csv.`,
    );
  }
}

export function translateUsdaGroup(
  group: unknown,
  lookups: unknown,
  includeBranded: boolean,
  nutrientPlans: Map<string, PlannedNutrient>,
) {
  return {
    source: 'USDA_FDC' as const,
    nutrients: [] as PlannedNutrient[],
    foods: translateUsdaFoodGroup(
      asGroup(group),
      asLookups(lookups),
      { includeBranded },
      nutrientPlans,
    ),
  };
}

export function finishUsdaNutrients(
  nutrientPlans: Map<string, PlannedNutrient>,
): PlannedNutrient[] {
  return finalizeUsdaNutrientPlans(nutrientPlans);
}

async function requireUsdaFiles(directory: string): Promise<void> {
  for (const name of USDA_REQUIRED_FILES) {
    if (!(await usdaFileExists(directory, name))) {
      throw new NutritionIngestionError(
        `USDA file "${name}" was not found in ${directory}.`,
      );
    }
  }
}

async function usdaDirectoryBytes(
  directory: string,
  includeBranded: boolean,
): Promise<number> {
  let total = 0;
  const names = [
    ...USDA_REQUIRED_FILES,
    FOUNDATION_FOOD_FILE,
    ...(includeBranded ? [BRANDED_FILE] : []),
  ];
  for (const name of names) {
    const path = await resolveUsdaFileOrNull(directory, name);
    if (path !== null) {
      total += await referenceFileSize(path);
    }
  }
  return total;
}

async function readActiveFoundationIds(
  directory: string,
  counters: ReferenceStreamCounters,
  report: () => Promise<void>,
): Promise<Set<string> | null> {
  const path = await resolveUsdaFileOrNull(directory, FOUNDATION_FOOD_FILE);
  if (path === null) {
    return null;
  }
  const ids = new Set<string>();
  let columns: UsdaColumnIndex | null = null;
  for await (const record of streamReferenceCsvRecords(path, {
    fileName: FOUNDATION_FOOD_FILE,
  })) {
    counters.processedRows += 1;
    if (record.recordNumber === 1) {
      columns = indexUsdaColumns(FOUNDATION_FOOD_FILE, record.fields);
      if (!columns.indexByName.has('fdc_id')) {
        throw new NutritionIngestionError(
          `USDA ${FOUNDATION_FOOD_FILE} is missing required column "fdc_id".`,
        );
      }
      continue;
    }
    if (columns === null) {
      throw new NutritionIngestionError('The CSV has no header row.');
    }
    const id = usdaCsvCell(
      FOUNDATION_FOOD_FILE,
      columns,
      record.fields,
      record.recordNumber,
      'fdc_id',
    );
    if (id !== null) {
      ids.add(id);
    }
    if (ids.size > USDA_FOUNDATION_ID_LIMIT) {
      throw new NutritionIngestionError(
        `USDA ${FOUNDATION_FOOD_FILE} has more than ${USDA_FOUNDATION_ID_LIMIT} active foods.`,
      );
    }
  }
  counters.processedBytes += await referenceFileSize(path);
  await report();
  return ids;
}

async function stageFoods(
  db: ReferenceSqlClient,
  importId: string,
  directory: string,
  includeBranded: boolean,
  activeFoundationIds: ReadonlySet<string> | null,
  counters: ReferenceStreamCounters,
  report: () => Promise<void>,
  inspection: ReferenceAdapterInspection,
  includeBrandedForReason: boolean,
): Promise<void> {
  const path = await resolveUsdaFile(directory, 'food.csv');
  let columns: UsdaColumnIndex | null = null;
  const records = streamReferenceCsvRecords(path, { fileName: 'food.csv' });
  const dataRecords = async function* () {
    for await (const record of records) {
      if (record.recordNumber === 1) {
        columns = indexUsdaColumns('food.csv', record.fields);
        continue;
      }
      yield record;
    }
  };
  for await (const batch of batchReferenceRecords(dataRecords(), (record) =>
    csvRecordBytes(record.fields),
  )) {
    if (columns === null) {
      throw new NutritionIngestionError('USDA file "food.csv" is required.');
    }
    const foods: UsdaFoodRow[] = [];
    const skipped: { fdcId: string; reason: string }[] = [];
    for (const record of batch) {
      const dataType =
        usdaCsvCell(
          'food.csv',
          columns,
          record.fields,
          record.recordNumber,
          'data_type',
        ) ?? '';
      const fdcId =
        usdaCsvCell(
          'food.csv',
          columns,
          record.fields,
          record.recordNumber,
          'fdc_id',
        ) ?? '';
      if (
        shouldSkipFood(dataType, fdcId, includeBranded, activeFoundationIds)
      ) {
        const reason = usdaSkipReason(dataType, includeBrandedForReason);
        addUsdaSkip(
          inspection,
          'foods',
          reason,
          fdcId,
          'food.csv',
          record.recordNumber,
        );
        if (fdcId !== '') {
          skipped.push({ fdcId, reason });
        }
        continue;
      }
      foods.push(parseUsdaFoodRow(columns, record.fields, record.recordNumber));
    }
    await insertSkipped(db, importId, skipped);
    await insertFoods(db, importId, foods);
    counters.processedRows += batch.length;
    await report();
  }
  counters.processedBytes += await referenceFileSize(path);
  await report();
}

function shouldSkipFood(
  dataType: string,
  fdcId: string,
  includeBranded: boolean,
  activeFoundationIds: ReadonlySet<string> | null,
): boolean {
  if (fdcId === '') {
    return false;
  }
  if (!includeBranded && dataType === USDA_BRANDED_DATA_TYPE) {
    return true;
  }
  if (USDA_UNPUBLISHED_DATA_TYPES.has(dataType)) {
    return true;
  }
  return (
    dataType === 'foundation_food' &&
    activeFoundationIds !== null &&
    !activeFoundationIds.has(fdcId)
  );
}

async function stageSimpleFile(
  db: ReferenceSqlClient,
  importId: string,
  directory: string,
  fileName: string,
  counters: ReferenceStreamCounters,
  report: () => Promise<void>,
  insert: (
    columns: UsdaColumnIndex,
    rows: { recordNumber: number; fields: readonly string[] }[],
  ) => Promise<void>,
): Promise<void> {
  void db;
  void importId;
  const path = await resolveUsdaFile(directory, fileName);
  let columns: UsdaColumnIndex | null = null;
  const records = streamReferenceCsvRecords(path, { fileName });
  const dataRecords = async function* () {
    for await (const record of records) {
      if (record.recordNumber === 1) {
        columns = indexUsdaColumns(fileName, record.fields);
        continue;
      }
      yield record;
    }
  };
  for await (const batch of batchReferenceRecords(dataRecords(), (record) =>
    csvRecordBytes(record.fields),
  )) {
    if (columns === null) {
      throw new NutritionIngestionError(`USDA file "${fileName}" is required.`);
    }
    await insert(columns, batch);
    counters.processedRows += batch.length;
    await report();
  }
  counters.processedBytes += await referenceFileSize(path);
  await report();
}

async function stageRelatedFile(
  db: ReferenceSqlClient,
  importId: string,
  directory: string,
  fileName: 'food_nutrient.csv' | 'food_portion.csv',
  dropEmptyFdcId: boolean,
  counters: ReferenceStreamCounters,
  report: () => Promise<void>,
  inspection: ReferenceAdapterInspection,
): Promise<void> {
  const path = await resolveUsdaFile(directory, fileName);
  let columns: UsdaColumnIndex | null = null;
  const records = streamReferenceCsvRecords(path, { fileName });
  const dataRecords = async function* () {
    for await (const record of records) {
      if (record.recordNumber === 1) {
        columns = indexUsdaColumns(fileName, record.fields);
        continue;
      }
      yield record;
    }
  };
  for await (const batch of batchReferenceRecords(dataRecords(), (record) =>
    csvRecordBytes(record.fields),
  )) {
    if (columns === null) {
      throw new NutritionIngestionError(`USDA file "${fileName}" is required.`);
    }
    const kept: { recordNumber: number; fields: readonly string[] }[] = [];
    const ids = batch
      .map(
        (record) =>
          usdaCsvCell(
            fileName,
            columns as UsdaColumnIndex,
            record.fields,
            record.recordNumber,
            'fdc_id',
          ) ?? '',
      )
      .filter((id) => id !== '');
    const skipped = await skippedReasons(db, importId, ids);
    const entityType =
      fileName === 'food_nutrient.csv' ? 'foodNutrients' : 'portions';
    for (const record of batch) {
      const fdcId =
        usdaCsvCell(
          fileName,
          columns,
          record.fields,
          record.recordNumber,
          'fdc_id',
        ) ?? '';
      const rowId =
        usdaCsvCell(
          fileName,
          columns,
          record.fields,
          record.recordNumber,
          'id',
        ) ?? '';
      if (fdcId === '') {
        if (!dropEmptyFdcId) {
          kept.push(record);
        } else {
          addUsdaSkip(
            inspection,
            entityType,
            'empty_food_id',
            rowId,
            fileName,
            record.recordNumber,
          );
        }
        continue;
      }
      const reason = skipped.get(fdcId);
      if (reason === undefined) {
        kept.push(record);
      } else {
        addUsdaSkip(
          inspection,
          entityType,
          reason,
          rowId,
          fileName,
          record.recordNumber,
        );
      }
    }
    if (fileName === 'food_nutrient.csv') {
      await insertFoodNutrients(db, importId, kept, columns);
    } else {
      await insertFoodPortions(db, importId, kept, columns);
    }
    counters.processedRows += batch.length;
    await report();
  }
  counters.processedBytes += await referenceFileSize(path);
  await report();
}

async function insertFoods(
  db: ReferenceSqlClient,
  importId: string,
  rows: readonly UsdaFoodRow[],
): Promise<void> {
  await assertUnique(
    db,
    importId,
    'food.csv',
    'fdc_id',
    rows.map((row) => row.fdcId),
    async (ids) =>
      (
        await db.usdaFood.findMany({
          where: { importId, fdcId: { in: ids } },
          select: { fdcId: true },
        })
      ).map((row) => row.fdcId),
  );
  await writeChunks(rows, 8, (data) =>
    db.usdaFood.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
}

async function insertSkipped(
  db: ReferenceSqlClient,
  importId: string,
  rows: readonly { fdcId: string; reason: string }[],
): Promise<void> {
  const unique = new Map<string, string>();
  for (const row of rows) {
    if (!unique.has(row.fdcId)) {
      unique.set(row.fdcId, row.reason);
    }
  }
  await writeChunks([...unique.entries()], 3, (data) =>
    db.usdaSkippedFood.createMany({
      data: data.map(([fdcId, reason]) => ({ importId, fdcId, reason })),
      skipDuplicates: true,
    }),
  );
}

async function insertNutrients(
  db: ReferenceSqlClient,
  importId: string,
  records: { recordNumber: number; fields: readonly string[] }[],
  columns: UsdaColumnIndex,
): Promise<void> {
  const rows = records.map((record) =>
    parseUsdaNutrientRow(columns, record.fields, record.recordNumber),
  );
  await assertUnique(
    db,
    importId,
    'nutrient.csv',
    'id',
    rows.map((row) => row.usdaId),
    async (ids) =>
      (
        await db.usdaNutrient.findMany({
          where: { importId, usdaId: { in: ids } },
          select: { usdaId: true },
        })
      ).map((row) => row.usdaId),
  );
  await writeChunks(rows, 6, (data) =>
    db.usdaNutrient.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
}

async function insertMeasures(
  db: ReferenceSqlClient,
  importId: string,
  records: { recordNumber: number; fields: readonly string[] }[],
  columns: UsdaColumnIndex,
): Promise<void> {
  const rows = records.map((record) =>
    parseUsdaMeasureUnitRow(columns, record.fields, record.recordNumber),
  );
  await assertUnique(
    db,
    importId,
    'measure_unit.csv',
    'id',
    rows.map((row) => row.usdaId),
    async (ids) =>
      (
        await db.usdaMeasureUnit.findMany({
          where: { importId, usdaId: { in: ids } },
          select: { usdaId: true },
        })
      ).map((row) => row.usdaId),
  );
  await writeChunks(rows, 3, (data) =>
    db.usdaMeasureUnit.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
}

async function insertCategories(
  db: ReferenceSqlClient,
  importId: string,
  records: { recordNumber: number; fields: readonly string[] }[],
  columns: UsdaColumnIndex,
): Promise<void> {
  const rows = records.map((record) =>
    parseUsdaFoodCategoryRow(columns, record.fields, record.recordNumber),
  );
  await assertUnique(
    db,
    importId,
    'food_category.csv',
    'id',
    rows.map((row) => row.usdaId),
    async (ids) =>
      (
        await db.usdaFoodCategory.findMany({
          where: { importId, usdaId: { in: ids } },
          select: { usdaId: true },
        })
      ).map((row) => row.usdaId),
  );
  await writeChunks(rows, 4, (data) =>
    db.usdaFoodCategory.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
}

async function insertFoodNutrients(
  db: ReferenceSqlClient,
  importId: string,
  records: { recordNumber: number; fields: readonly string[] }[],
  columns: UsdaColumnIndex,
): Promise<void> {
  const rows = records.map((record) =>
    parseUsdaFoodNutrientRow(columns, record.fields, record.recordNumber),
  );
  await assertUnique(
    db,
    importId,
    'food_nutrient.csv',
    'id',
    rows.map((row) => row.usdaId),
    async (ids) =>
      (
        await db.usdaFoodNutrient.findMany({
          where: { importId, usdaId: { in: ids } },
          select: { usdaId: true },
        })
      ).map((row) => row.usdaId),
  );
  await writeChunks(rows, 12, (data) =>
    db.usdaFoodNutrient.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
}

async function insertFoodPortions(
  db: ReferenceSqlClient,
  importId: string,
  records: { recordNumber: number; fields: readonly string[] }[],
  columns: UsdaColumnIndex,
): Promise<void> {
  const rows = records.map((record) =>
    parseUsdaFoodPortionRow(columns, record.fields, record.recordNumber),
  );
  await assertUnique(
    db,
    importId,
    'food_portion.csv',
    'id',
    rows.map((row) => row.usdaId),
    async (ids) =>
      (
        await db.usdaFoodPortion.findMany({
          where: { importId, usdaId: { in: ids } },
          select: { usdaId: true },
        })
      ).map((row) => row.usdaId),
  );
  await writeChunks(rows, 13, (data) =>
    db.usdaFoodPortion.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
}

async function insertBranded(
  db: ReferenceSqlClient,
  importId: string,
  records: { recordNumber: number; fields: readonly string[] }[],
  columns: UsdaColumnIndex,
): Promise<void> {
  const rows = records.map((record) =>
    parseUsdaBrandedFoodRow(columns, record.fields, record.recordNumber),
  );
  await assertUnique(
    db,
    importId,
    'branded_food.csv',
    'fdc_id',
    rows.map((row) => row.fdcId),
    async (ids) =>
      (
        await db.usdaBrandedFood.findMany({
          where: { importId, fdcId: { in: ids } },
          select: { fdcId: true },
        })
      ).map((row) => row.fdcId),
  );
  await writeChunks(rows, 21, (data) =>
    db.usdaBrandedFood.createMany({
      data: data.map((row) => ({ ...row, importId })),
    }),
  );
}

async function skippedReasons(
  db: ReferenceSqlClient,
  importId: string,
  ids: readonly string[],
): Promise<Map<string, string>> {
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await db.usdaSkippedFood.findMany({
    where: { importId, fdcId: { in: [...new Set(ids)] } },
    select: { fdcId: true, reason: true },
  });
  return new Map(rows.map((row) => [row.fdcId, row.reason]));
}

async function skipBrandedFile(
  directory: string,
  counters: ReferenceStreamCounters,
  report: () => Promise<void>,
  inspection: ReferenceAdapterInspection,
): Promise<void> {
  const path = await resolveUsdaFile(directory, BRANDED_FILE);
  for await (const record of streamReferenceCsvRecords(path, {
    fileName: BRANDED_FILE,
  })) {
    if (record.recordNumber === 1) {
      continue;
    }
    counters.processedRows += 1;
    inspection.skippedCounts.referenceData =
      (inspection.skippedCounts.referenceData ?? 0) + 1;
    const existing = inspection.skipped.find(
      (group) =>
        group.entityType === 'referenceData' &&
        group.reason === 'branded_excluded',
    );
    if (existing === undefined) {
      inspection.skipped.push({
        entityType: 'referenceData',
        reason: 'branded_excluded',
        count: 1,
        samples: [],
      });
    } else {
      existing.count += 1;
    }
  }
  counters.processedBytes += await referenceFileSize(path);
  await report();
}

export async function countUsdaDirectoryRows(
  directory: string,
): Promise<Record<ReferenceImportEntityType, number>> {
  const counts = emptyNutritionSourceCounts();
  counts.foods = await countCsvRows(directory, 'food.csv');
  counts.nutrientDefinitions = await countCsvRows(directory, 'nutrient.csv');
  counts.foodNutrients = await countCsvRows(directory, 'food_nutrient.csv');
  counts.portions = await countCsvRows(directory, 'food_portion.csv');
  counts.referenceData =
    (await countCsvRows(directory, 'measure_unit.csv')) +
    (await countCsvRows(directory, 'food_category.csv')) +
    (await countCsvRows(directory, BRANDED_FILE));
  return counts;
}

export async function countUsdaStoredStagingRows(
  db: ReferenceSqlClient,
  importId: string,
): Promise<Record<ReferenceImportEntityType, number>> {
  const [
    foods,
    nutrients,
    foodNutrients,
    portions,
    measures,
    categories,
    branded,
  ] = await Promise.all([
    db.usdaFood.count({ where: { importId } }),
    db.usdaNutrient.count({ where: { importId } }),
    db.usdaFoodNutrient.count({ where: { importId } }),
    db.usdaFoodPortion.count({ where: { importId } }),
    db.usdaMeasureUnit.count({ where: { importId } }),
    db.usdaFoodCategory.count({ where: { importId } }),
    db.usdaBrandedFood.count({ where: { importId } }),
  ]);
  return {
    foods,
    nutrientDefinitions: nutrients,
    foodNutrients,
    portions,
    referenceData: measures + categories + branded,
  };
}

export async function inspectUsdaStoredStaging(
  db: ReferenceSqlClient,
  importId: string,
  includeBranded: boolean,
): Promise<ReferenceAdapterInspection> {
  const inspection = emptyInspection();
  const lookups = await loadUsdaLookups(db, importId);
  const foodCount = await countUsdaStagingFoods(db, importId);
  for (let offset = 0; offset < foodCount; offset += 250) {
    const group = await readUsdaStagingGroup(db, importId, offset, 250);
    const part = inspectUsdaTranslation(
      {
        foods: group.foods,
        nutrients: [...lookups.nutrients],
        foodNutrients: group.foodNutrients,
        foodPortions: group.foodPortions,
        measureUnits: [...lookups.measureUnits],
        foodCategories: [...lookups.foodCategories],
        brandedFoods: group.brandedFoods,
      },
      { includeBranded },
    );
    mergeInspection(inspection, part);
  }
  return inspection;
}

async function countCsvRows(
  directory: string,
  fileName: string,
): Promise<number> {
  const path = await resolveUsdaFileOrNull(directory, fileName);
  if (path === null) {
    return 0;
  }
  let rows = 0;
  for await (const record of streamReferenceCsvRecords(path, { fileName })) {
    if (record.recordNumber > 1) {
      rows += 1;
    }
  }
  return rows;
}

function mergeInspection(
  target: ReferenceAdapterInspection,
  part: ReferenceAdapterInspection,
): void {
  for (const [entityType, count] of Object.entries(part.skippedCounts)) {
    const key = entityType as ReferenceImportEntityType;
    target.skippedCounts[key] = (target.skippedCounts[key] ?? 0) + (count ?? 0);
  }
  for (const group of part.skipped) {
    const existing = target.skipped.find(
      (candidate) =>
        candidate.entityType === group.entityType &&
        candidate.reason === group.reason,
    );
    if (existing === undefined) {
      target.skipped.push({ ...group, samples: [...group.samples] });
    } else {
      existing.count += group.count;
      for (const sample of group.samples) {
        if (existing.samples.length < 5) {
          existing.samples.push(sample);
        }
      }
    }
  }
  for (const nutrient of part.unmappedCodes) {
    const existing = target.unmappedCodes.find(
      (candidate) => candidate.sourceCode === nutrient.sourceCode,
    );
    if (existing === undefined) {
      target.unmappedCodes.push({ ...nutrient });
    } else {
      existing.count += nutrient.count;
    }
  }
}

async function assertUnique(
  db: ReferenceSqlClient,
  importId: string,
  fileName: string,
  column: string,
  ids: readonly string[],
  existing: (ids: string[]) => Promise<string[]>,
): Promise<void> {
  void db;
  void importId;
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) {
      throw new NutritionIngestionError(
        `USDA ${fileName} ${column} "${id}" is duplicated.`,
      );
    }
    seen.add(id);
  }
  const found = await existing([...seen]);
  if (found[0] !== undefined) {
    throw new NutritionIngestionError(
      `USDA ${fileName} ${column} "${found[0]}" is duplicated.`,
    );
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

async function usdaFileExists(
  directory: string,
  name: string,
): Promise<boolean> {
  return (await resolveUsdaFileOrNull(directory, name)) !== null;
}

async function resolveUsdaFile(
  directory: string,
  name: string,
): Promise<string> {
  const path = await resolveUsdaFileOrNull(directory, name);
  if (path === null) {
    throw new NutritionIngestionError(
      `USDA file "${name}" was not found in ${directory}.`,
    );
  }
  return path;
}

async function resolveUsdaFileOrNull(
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

function assertLookupLimit(
  fileName: string,
  count: number,
  limit: number,
): void {
  if (count > limit) {
    throw new NutritionIngestionError(
      `USDA ${fileName} has ${count} rows, which is more than the ${limit} lookup rows this importer keeps in memory.`,
    );
  }
}

function asGroup(group: unknown): {
  foods: UsdaFoodRow[];
  foodNutrients: UsdaFoodNutrientRow[];
  foodPortions: UsdaFoodPortionRow[];
  brandedFoods: UsdaBrandedFoodRow[];
} {
  if (typeof group !== 'object' || group === null) {
    throw new NutritionIngestionError('USDA staging group is missing.');
  }
  return group as {
    foods: UsdaFoodRow[];
    foodNutrients: UsdaFoodNutrientRow[];
    foodPortions: UsdaFoodPortionRow[];
    brandedFoods: UsdaBrandedFoodRow[];
  };
}

function asLookups(lookups: unknown): UsdaTranslationLookups {
  if (typeof lookups !== 'object' || lookups === null) {
    throw new NutritionIngestionError('USDA lookup tables are missing.');
  }
  return lookups as UsdaTranslationLookups;
}
