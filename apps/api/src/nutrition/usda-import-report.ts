import {
  canonicalNutrientByUsdaNbr,
  isCalorieUsdaNbr,
} from './canonical-nutrients.js';
import { parseCsv } from './csv.js';
import { normalizeNutrientAmount } from './decimal.js';
import type { ReferenceSourceOptions } from '../reference-data/pipeline/reference-source-adapter.js';
import {
  emptyInspection,
  sampleFromSourceId,
  type ReferenceAdapterFailure,
  type ReferenceAdapterInspection,
} from '../reference-data/pipeline/reference-import-report.js';
import { emptyNutritionSourceCounts } from './nutrition-source-counts.js';
import {
  USDA_BRANDED_DATA_TYPE,
  USDA_DEFAULT_DATA_TYPES,
  USDA_KNOWN_DATA_TYPES,
} from './usda-plan.js';
import type { UsdaStagingRows } from './usda-layout.js';

const UNPUBLISHED = new Set<string>(
  USDA_KNOWN_DATA_TYPES.filter(
    (dataType) =>
      dataType !== USDA_BRANDED_DATA_TYPE &&
      !USDA_DEFAULT_DATA_TYPES.some((published) => published === dataType),
  ),
);

export function countUsdaSourceRows(
  files: unknown,
): Record<
  | 'foods'
  | 'nutrientDefinitions'
  | 'foodNutrients'
  | 'portions'
  | 'referenceData',
  number
> {
  const counts = emptyNutritionSourceCounts();
  const record = asFileMap(files);
  if (record === null) {
    return counts;
  }
  counts.foods = csvRowCount(record['food.csv']);
  counts.nutrientDefinitions = csvRowCount(record['nutrient.csv']);
  counts.foodNutrients = csvRowCount(record['food_nutrient.csv']);
  counts.portions = csvRowCount(record['food_portion.csv']);
  counts.referenceData =
    csvRowCount(record['measure_unit.csv']) +
    csvRowCount(record['food_category.csv']) +
    csvRowCount(record['branded_food.csv']);
  return counts;
}

export function countUsdaStagingRows(
  rows: UsdaStagingRows,
): Record<
  | 'foods'
  | 'nutrientDefinitions'
  | 'foodNutrients'
  | 'portions'
  | 'referenceData',
  number
> {
  return {
    foods: rows.foods.length,
    nutrientDefinitions: rows.nutrients.length,
    foodNutrients: rows.foodNutrients.length,
    portions: rows.foodPortions.length,
    referenceData:
      rows.measureUnits.length +
      rows.foodCategories.length +
      rows.brandedFoods.length,
  };
}

export function inspectUsdaPreparedFiles(
  originalFiles: unknown,
  preparedFiles: unknown,
  options: ReferenceSourceOptions,
): ReferenceAdapterInspection {
  const inspection = emptyInspection();
  const original = asFileMap(originalFiles);
  const prepared = asFileMap(preparedFiles);
  if (original === null || prepared === null) {
    return inspection;
  }
  const includeBranded = options.includeBranded === true;
  const originalFoods = csvTable(original['food.csv']);
  const preparedFoods = csvTable(prepared['food.csv']);
  if (originalFoods === null) {
    return inspection;
  }
  const keptIds = new Set(
    (preparedFoods?.rows ?? []).map((row) =>
      cell(preparedFoods, row, 'fdc_id'),
    ),
  );
  for (const [index, row] of originalFoods.rows.entries()) {
    const fdcId = cell(originalFoods, row, 'fdc_id');
    const dataType = cell(originalFoods, row, 'data_type');
    if (fdcId !== '' && keptIds.has(fdcId)) {
      continue;
    }
    const reason = skipReason(dataType, includeBranded);
    addUsdaSkip(inspection, 'foods', reason, fdcId, 'food.csv', index + 2);
  }

  skipDroppedRows(
    inspection,
    original['food_nutrient.csv'],
    prepared['food_nutrient.csv'],
    'foodNutrients',
    'food_nutrient.csv',
    originalFoods,
    includeBranded,
  );
  skipDroppedRows(
    inspection,
    original['food_portion.csv'],
    prepared['food_portion.csv'],
    'portions',
    'food_portion.csv',
    originalFoods,
    includeBranded,
    true,
  );

  const originalBranded = csvRowCount(original['branded_food.csv']);
  const preparedBranded = csvRowCount(prepared['branded_food.csv']);
  if (originalBranded > preparedBranded) {
    inspection.skippedCounts.referenceData =
      (inspection.skippedCounts.referenceData ?? 0) +
      (originalBranded - preparedBranded);
    inspection.skipped.push({
      entityType: 'referenceData',
      reason: 'branded_excluded',
      count: originalBranded - preparedBranded,
      samples: brandedSamples(original['branded_food.csv']),
    });
  }
  return inspection;
}

export function inspectUsdaTranslation(
  staging: UsdaStagingRows,
  options: ReferenceSourceOptions,
): ReferenceAdapterInspection {
  const inspection = emptyInspection();
  const includeBranded = options.includeBranded === true;
  const published = new Set(
    staging.foods
      .filter((food) => publishes(food.dataType, includeBranded))
      .map((food) => food.fdcId),
  );
  for (const food of staging.foods) {
    if (published.has(food.fdcId)) {
      continue;
    }
    addUsdaSkip(
      inspection,
      'foods',
      skipReason(food.dataType, includeBranded),
      food.fdcId,
      'food.csv',
      null,
    );
  }
  const nutrients = new Map(staging.nutrients.map((row) => [row.usdaId, row]));
  const unmapped = new Map<string, number>();
  for (const row of staging.foodNutrients) {
    if (!published.has(row.fdcId)) {
      addUsdaSkip(
        inspection,
        'foodNutrients',
        'unpublished_food',
        row.usdaId,
        'food_nutrient.csv',
        null,
      );
      continue;
    }
    if (row.amount === null) {
      addUsdaSkip(
        inspection,
        'foodNutrients',
        'missing_value',
        row.usdaId,
        'food_nutrient.csv',
        null,
      );
      continue;
    }
    try {
      if (normalizeNutrientAmount(row.amount) === null) {
        addUsdaSkip(
          inspection,
          'foodNutrients',
          'negative_amount',
          row.usdaId,
          'food_nutrient.csv',
          null,
        );
        continue;
      }
    } catch {
      continue;
    }
    const definition = nutrients.get(row.nutrientId);
    if (definition === undefined) {
      continue;
    }
    const sourceNbr = definition.nutrientNbr ?? `FDC-${definition.usdaId}`;
    if (
      definition.nutrientNbr !== null &&
      (canonicalNutrientByUsdaNbr(definition.nutrientNbr) !== undefined ||
        isCalorieUsdaNbr(definition.nutrientNbr))
    ) {
      continue;
    }
    unmapped.set(sourceNbr, (unmapped.get(sourceNbr) ?? 0) + 1);
  }
  for (const row of staging.foodPortions) {
    if (!published.has(row.fdcId)) {
      addUsdaSkip(
        inspection,
        'portions',
        'unpublished_food',
        row.usdaId,
        'food_portion.csv',
        null,
      );
    }
  }
  inspection.unmappedCodes = [...unmapped.entries()].map(
    ([sourceCode, count]) => ({ sourceCode, count }),
  );
  return inspection;
}

export function classifyUsdaFailure(
  error: unknown,
): ReferenceAdapterFailure | null {
  const message = error instanceof Error ? error.message : '';
  if (message === '') {
    return null;
  }
  const fileMatch = message.match(/USDA ([A-Za-z0-9._-]+\.csv)/);
  const fileName = fileMatch?.[1] ?? null;
  const rowMatch = message.match(/ row (\d+)/);
  const rowNumber =
    rowMatch === undefined || rowMatch === null ? null : Number(rowMatch[1]);
  const idMatch = message.match(
    /(?:fdc_id|food|nutrient|portion) "?([0-9]{1,20})"?/,
  );
  const sourceId = idMatch?.[1] ?? null;
  let reason = 'unknown_file_layout';
  if (/duplicated/.test(message)) {
    reason = 'duplicate_id';
  } else if (/is empty|missing required column/.test(message)) {
    reason = /missing required column/.test(message)
      ? 'unknown_file_layout'
      : 'missing_value';
  } else if (/was not in|is not in food\.csv|references fdc_id/.test(message)) {
    reason = 'missing_reference';
  } else if (/greater than zero|negative/.test(message)) {
    reason = 'negative_amount';
  } else if (
    /unknown column|unknown data_type|not part of the layout|could not be parsed/.test(
      message,
    )
  ) {
    reason = 'unknown_file_layout';
  } else if (/amount|gram_weight|decimal/.test(message)) {
    reason = 'invalid_value';
  }
  const entityType = entityFromFile(fileName, message);
  return {
    entityType,
    reason,
    sample: sampleFromSourceId(sourceId, fileName, rowNumber),
  };
}

function skipDroppedRows(
  inspection: ReferenceAdapterInspection,
  originalText: string | undefined,
  preparedText: string | undefined,
  entityType: 'foodNutrients' | 'portions',
  fileName: string,
  foods: CsvTable,
  includeBranded: boolean,
  dropEmptyFdcId = false,
): void {
  const original = csvTable(originalText);
  const prepared = csvTable(preparedText);
  if (original === null) {
    return;
  }
  const kept = new Set(
    (prepared?.rows ?? []).map((row) => cell(prepared, row, 'id')),
  );
  const foodTypes = foodTypeById(foods);
  for (const [index, row] of original.rows.entries()) {
    const id = cell(original, row, 'id');
    if (id !== '' && kept.has(id)) {
      continue;
    }
    const fdcId = cell(original, row, 'fdc_id');
    const reason =
      dropEmptyFdcId && fdcId === ''
        ? 'empty_food_id'
        : skipReason(foodTypes.get(fdcId) ?? '', includeBranded);
    addUsdaSkip(inspection, entityType, reason, id, fileName, index + 2);
  }
}

export function addUsdaSkip(
  inspection: ReferenceAdapterInspection,
  entityType: 'foods' | 'foodNutrients' | 'portions' | 'referenceData',
  reason: string,
  sourceId: string,
  fileName: string,
  rowNumber: number | null,
): void {
  inspection.skippedCounts[entityType] =
    (inspection.skippedCounts[entityType] ?? 0) + 1;
  const existing = inspection.skipped.find(
    (group) => group.entityType === entityType && group.reason === reason,
  );
  const sample = sampleFromSourceId(
    sourceId === '' ? null : sourceId,
    fileName,
    rowNumber,
  );
  if (existing === undefined) {
    inspection.skipped.push({
      entityType,
      reason,
      count: 1,
      samples: [sample],
    });
    return;
  }
  existing.count += 1;
  if (existing.samples.length < 5) {
    existing.samples.push(sample);
  }
}

export function usdaSkipReason(
  dataType: string,
  includeBranded: boolean,
): string {
  return skipReason(dataType, includeBranded);
}

function skipReason(dataType: string, includeBranded: boolean): string {
  if (!includeBranded && dataType === USDA_BRANDED_DATA_TYPE) {
    return 'branded_excluded';
  }
  if (UNPUBLISHED.has(dataType)) {
    return 'unpublished_data_type';
  }
  if (dataType === 'foundation_food') {
    return 'inactive_foundation_food';
  }
  return 'unpublished_food';
}

function publishes(dataType: string, includeBranded: boolean): boolean {
  if (USDA_DEFAULT_DATA_TYPES.some((candidate) => candidate === dataType)) {
    return true;
  }
  return includeBranded && dataType === USDA_BRANDED_DATA_TYPE;
}

function entityFromFile(
  fileName: string | null,
  message: string,
): ReferenceAdapterFailure['entityType'] {
  if (fileName === 'food.csv' || /USDA food /.test(message)) {
    return 'foods';
  }
  if (fileName === 'nutrient.csv' || /USDA nutrient /.test(message)) {
    return 'nutrientDefinitions';
  }
  if (fileName === 'food_nutrient.csv' || /nutrient_id/.test(message)) {
    return 'foodNutrients';
  }
  if (fileName === 'food_portion.csv' || /portion /.test(message)) {
    return 'portions';
  }
  return 'referenceData';
}

interface CsvTable {
  headers: readonly string[];
  rows: readonly (readonly string[])[];
}

function csvTable(text: string | undefined): CsvTable | null {
  if (text === undefined) {
    return null;
  }
  try {
    return parseCsv(text);
  } catch {
    return null;
  }
}

function csvRowCount(text: string | undefined): number {
  return csvTable(text)?.rows.length ?? 0;
}

function cell(
  table: CsvTable | null,
  row: readonly string[],
  column: string,
): string {
  if (table === null) {
    return '';
  }
  const index = table.headers.indexOf(column);
  if (index === -1) {
    return '';
  }
  return (row[index] ?? '').trim();
}

function foodTypeById(foods: CsvTable): Map<string, string> {
  const types = new Map<string, string>();
  for (const row of foods.rows) {
    const id = cell(foods, row, 'fdc_id');
    if (id !== '') {
      types.set(id, cell(foods, row, 'data_type'));
    }
  }
  return types;
}

function brandedSamples(text: string | undefined) {
  const table = csvTable(text);
  if (table === null) {
    return [];
  }
  return table.rows
    .slice(0, 5)
    .map((row, index) =>
      sampleFromSourceId(
        cell(table, row, 'fdc_id') || null,
        'branded_food.csv',
        index + 2,
      ),
    );
}

function asFileMap(files: unknown): Record<string, string> | null {
  if (typeof files !== 'object' || files === null || Array.isArray(files)) {
    return null;
  }
  const record: Record<string, string> = {};
  for (const [name, value] of Object.entries(files)) {
    if (typeof value === 'string') {
      record[name] = value;
    }
  }
  return record;
}
