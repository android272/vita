import { parseCsv } from '../csv.js';
import { normalizeNutrientAmount } from '../decimal.js';
import {
  emptyInspection,
  sampleFromSourceId,
  type ReferenceAdapterFailure,
  type ReferenceAdapterInspection,
} from '../../reference-data/pipeline/reference-import-report.js';
import { emptyNutritionSourceCounts } from '../nutrition-source-counts.js';
import type { ReferenceImportEntityType } from '@vita/types';
import { cnfVolumeForMeasure } from './cnf-plan.js';
import { canonicalNutrientForCnf } from './cnf-nutrient-map.js';
import type { CnfStagingRows } from './cnf-layout.js';

const USER_DEFINED_MEASURE = '6';
const REFUSE_MEASURE = '3';
const YIELD_MEASURE = '9';

export function countCnfSourceRows(
  files: unknown,
): Record<ReferenceImportEntityType, number> {
  const counts = emptyNutritionSourceCounts();
  const record = asFileMap(files);
  if (record === null) {
    return counts;
  }
  counts.foods = csvRowCount(record['food_name.csv']);
  counts.nutrientDefinitions = csvRowCount(record['nutrient_name.csv']);
  counts.foodNutrients = csvRowCount(record['nutrient_amount.csv']);
  counts.portions = csvRowCount(record['measure_weight_conversion.csv']);
  counts.referenceData =
    csvRowCount(record['cnf_food_group.csv']) +
    csvRowCount(record['measure_type.csv']) +
    csvRowCount(record['measure_name.csv']);
  return counts;
}

export function countCnfStagingRows(
  rows: CnfStagingRows,
): Record<ReferenceImportEntityType, number> {
  return {
    foods: rows.foods.length,
    nutrientDefinitions: rows.nutrients.length,
    foodNutrients: rows.nutrientAmounts.length,
    portions: rows.measureWeights.length,
    referenceData:
      rows.foodGroups.length +
      rows.measureTypes.length +
      rows.measureNames.length,
  };
}

export function inspectCnfPreparedFiles(): ReferenceAdapterInspection {
  return emptyInspection();
}

export function inspectCnfTranslation(
  staging: CnfStagingRows,
): ReferenceAdapterInspection {
  const inspection = emptyInspection();
  const foods = new Map(staging.foods.map((row) => [row.foodCode, row]));
  const groups = new Set(staging.foodGroups.map((row) => row.foodGroupCode));
  const nutrients = new Map(
    staging.nutrients.map((row) => [row.nutrientCode, row]),
  );
  const measures = new Map(
    staging.measureNames.map((row) => [row.measureCode, row]),
  );
  const acceptedFoods = new Set<string>();
  const unmapped = new Map<string, number>();

  for (const food of staging.foods) {
    if (food.foodDescriptionEn.trim() === '') {
      addRejected(
        inspection,
        'foods',
        'missing_value',
        food.foodCode,
        'food_name.csv',
      );
      continue;
    }
    if (food.cnfFoodGroupCode !== null && !groups.has(food.cnfFoodGroupCode)) {
      addRejected(
        inspection,
        'foods',
        'missing_reference',
        food.foodCode,
        'food_name.csv',
      );
      continue;
    }
    acceptedFoods.add(food.foodCode);
  }

  for (const row of staging.nutrientAmounts) {
    const sourceId = `${row.foodCode}:${row.nutrientCode}`;
    if (!foods.has(row.foodCode) || !acceptedFoods.has(row.foodCode)) {
      addRejected(
        inspection,
        'foodNutrients',
        foods.has(row.foodCode) ? 'unpublished_food' : 'missing_reference',
        sourceId,
        'nutrient_amount.csv',
      );
      continue;
    }
    const definition = nutrients.get(row.nutrientCode);
    if (definition === undefined) {
      addRejected(
        inspection,
        'foodNutrients',
        'missing_reference',
        sourceId,
        'nutrient_amount.csv',
      );
      continue;
    }
    if (row.nutrientAmount === null) {
      addSkip(
        inspection,
        'foodNutrients',
        'missing_value',
        sourceId,
        'nutrient_amount.csv',
      );
      continue;
    }
    try {
      if (normalizeNutrientAmount(row.nutrientAmount) === null) {
        addSkip(
          inspection,
          'foodNutrients',
          'negative_amount',
          sourceId,
          'nutrient_amount.csv',
        );
        continue;
      }
    } catch {
      continue;
    }
    if (
      canonicalNutrientForCnf(
        definition.nutrientCode,
        definition.nutrientUnit,
      ) === undefined
    ) {
      unmapped.set(
        definition.nutrientCode,
        (unmapped.get(definition.nutrientCode) ?? 0) + 1,
      );
    }
  }

  for (const row of staging.measureWeights) {
    const sourceId = `${row.foodCode}:${row.measureTypeCode}:${row.measureCode}`;
    if (!foods.has(row.foodCode) || !acceptedFoods.has(row.foodCode)) {
      addRejected(
        inspection,
        'portions',
        foods.has(row.foodCode) ? 'unpublished_food' : 'missing_reference',
        sourceId,
        'measure_weight_conversion.csv',
      );
      continue;
    }
    if (row.measureTypeCode === REFUSE_MEASURE) {
      addSkip(
        inspection,
        'portions',
        'refuse_measure',
        sourceId,
        'measure_weight_conversion.csv',
      );
      continue;
    }
    if (row.measureTypeCode === YIELD_MEASURE) {
      addSkip(
        inspection,
        'portions',
        'yield_measure',
        sourceId,
        'measure_weight_conversion.csv',
      );
      continue;
    }
    if (row.measureTypeCode !== USER_DEFINED_MEASURE) {
      addSkip(
        inspection,
        'portions',
        'unsupported_measure_type',
        sourceId,
        'measure_weight_conversion.csv',
      );
      continue;
    }
    if (!measures.has(row.measureCode)) {
      addRejected(
        inspection,
        'portions',
        'missing_reference',
        sourceId,
        'measure_weight_conversion.csv',
      );
      continue;
    }
    if (row.measureWeightConversion === null) {
      addRejected(
        inspection,
        'portions',
        'missing_value',
        sourceId,
        'measure_weight_conversion.csv',
      );
      continue;
    }
    try {
      const grams = normalizeNutrientAmount(row.measureWeightConversion);
      if (grams === null || grams === '0') {
        addRejected(
          inspection,
          'portions',
          'non_positive_weight',
          sourceId,
          'measure_weight_conversion.csv',
        );
      }
    } catch {
      addRejected(
        inspection,
        'portions',
        'invalid_value',
        sourceId,
        'measure_weight_conversion.csv',
      );
    }
    const measure = measures.get(row.measureCode);
    if (measure !== undefined) {
      cnfVolumeForMeasure(measure.descriptionEn);
    }
  }

  inspection.unmappedCodes = [...unmapped.entries()].map(
    ([sourceCode, count]) => ({ sourceCode, count }),
  );
  return inspection;
}

export function classifyCnfFailure(
  error: unknown,
): ReferenceAdapterFailure | null {
  const message = error instanceof Error ? error.message : '';
  if (message === '') {
    return null;
  }
  const fileMatch = message.match(/CNF ([A-Za-z0-9._-]+\.csv)/);
  const fileName = fileMatch?.[1] ?? null;
  const rowMatch = message.match(/ row (\d+)/);
  const rowNumber =
    rowMatch === undefined || rowMatch === null ? null : Number(rowMatch[1]);
  let reason = 'unknown_file_layout';
  if (/more than once/.test(message)) {
    reason = 'duplicate_id';
  } else if (
    /missing required column|unknown column|is required/.test(message)
  ) {
    reason = 'unknown_file_layout';
  } else if (/not valid/.test(message)) {
    reason = 'invalid_value';
  } else if (/unit/.test(message)) {
    reason = 'invalid_value';
  }
  return {
    entityType: entityFromFile(fileName),
    reason,
    sample: sampleFromSourceId(null, fileName, rowNumber),
  };
}

function addSkip(
  inspection: ReferenceAdapterInspection,
  entityType: 'foods' | 'foodNutrients' | 'portions',
  reason: string,
  sourceId: string,
  fileName: string,
): void {
  inspection.skippedCounts[entityType] =
    (inspection.skippedCounts[entityType] ?? 0) + 1;
  addGroup(inspection.skipped, entityType, reason, sourceId, fileName);
}

function addRejected(
  inspection: ReferenceAdapterInspection,
  entityType: 'foods' | 'foodNutrients' | 'portions',
  reason: string,
  sourceId: string,
  fileName: string,
): void {
  inspection.rejectedCounts[entityType] =
    (inspection.rejectedCounts[entityType] ?? 0) + 1;
  addGroup(inspection.rejected, entityType, reason, sourceId, fileName);
}

function addGroup(
  groups: ReferenceAdapterInspection['skipped'],
  entityType: 'foods' | 'foodNutrients' | 'portions',
  reason: string,
  sourceId: string,
  fileName: string,
): void {
  const existing = groups.find(
    (group) => group.entityType === entityType && group.reason === reason,
  );
  const sample = sampleFromSourceId(sourceId, fileName, null);
  if (existing === undefined) {
    groups.push({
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

function entityFromFile(fileName: string | null): ReferenceImportEntityType {
  if (fileName === 'food_name.csv') {
    return 'foods';
  }
  if (fileName === 'nutrient_name.csv') {
    return 'nutrientDefinitions';
  }
  if (fileName === 'nutrient_amount.csv') {
    return 'foodNutrients';
  }
  if (fileName === 'measure_weight_conversion.csv') {
    return 'portions';
  }
  return 'referenceData';
}

function csvRowCount(text: string | undefined): number {
  if (text === undefined) {
    return 0;
  }
  try {
    return parseCsv(text).rows.length;
  } catch {
    return 0;
  }
}

function asFileMap(files: unknown): Record<string, string> | null {
  if (typeof files !== 'object' || files === null || Array.isArray(files)) {
    return null;
  }
  const parsed: Record<string, string> = {};
  for (const [name, value] of Object.entries(files)) {
    if (typeof value === 'string') {
      parsed[name] = value;
    }
  }
  return parsed;
}
