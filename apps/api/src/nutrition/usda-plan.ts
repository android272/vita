import type { VolumeUnitId } from '@vita/units';
import {
  caloriePreference,
  canonicalNutrientByCode,
  canonicalNutrientByUsdaNbr,
  isCalorieUsdaNbr,
  normalizeNutrientUnit,
  unmappedNutrientOrder,
} from './canonical-nutrients.js';
import type {
  CatalogTranslationPlan,
  PlannedFood,
  PlannedFoodNutrient,
  PlannedNutrient,
  PlannedPortion,
} from './catalog-plan.js';
import { USDA_FOOD_CATEGORY_SCHEME } from './catalog-plan.js';
import { hashFoodPayload } from './food-payload-hash.js';
import {
  isPositiveDecimal,
  normalizeDecimal,
  normalizeNutrientAmount,
} from './decimal.js';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';
import type {
  UsdaBrandedFoodRow,
  UsdaFoodCategoryRow,
  UsdaFoodNutrientRow,
  UsdaFoodPortionRow,
  UsdaFoodRow,
  UsdaMeasureUnitRow,
  UsdaNutrientRow,
  UsdaStagingRows,
} from './usda-layout.js';

/**
 * Data types published into Vita's catalog.
 * Foundation Foods and SR Legacy are the default. Branded Foods are included
 * only when the caller sets includeBranded. Other known USDA types are not
 * catalog foods. The bulk importer drops them before staging.
 */
export const USDA_DEFAULT_DATA_TYPES = [
  'foundation_food',
  'sr_legacy_food',
] as const;

export const USDA_BRANDED_DATA_TYPE = 'branded_food';

export const USDA_KNOWN_DATA_TYPES = [
  'foundation_food',
  'sr_legacy_food',
  'branded_food',
  'survey_fndds_food',
  'sample_food',
  'sub_sample_food',
  'agricultural_acquisition',
  'market_acquisition',
] as const;

const NUTRIENT_CODE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const TEXT_MAX = 2000;

/**
 * USDA measure_unit.name values that are volume units in @vita/units.
 * Mass units and "undetermined" (id 9999) are not in this map. A portion
 * still keeps its gram weight. Volume is set only when the name matches.
 */
const VOLUME_BY_MEASURE_NAME: Readonly<Record<string, VolumeUnitId>> = {
  cup: 'cup',
  tablespoon: 'tbsp',
  tablespoons: 'tbsp',
  teaspoon: 'tsp',
  teaspoons: 'tsp',
  liter: 'L',
  litre: 'L',
  milliliter: 'mL',
  millilitre: 'mL',
  ml: 'mL',
  'fl oz': 'fl oz',
  'fluid ounce': 'fl oz',
  'fluid ounces': 'fl oz',
  pint: 'pint',
  pints: 'pint',
  quart: 'quart',
  quarts: 'quart',
  gallon: 'gallon',
  gallons: 'gallon',
};

export interface UsdaTranslationOptions {
  /** Branded foods stay in staging and are not written unless this is true. */
  readonly includeBranded: boolean;
}

export type {
  PlannedFood,
  PlannedFoodNutrient,
  PlannedNutrient,
  PlannedPortion,
} from './catalog-plan.js';

export interface UsdaTranslationPlan extends CatalogTranslationPlan {
  source: 'USDA_FDC';
}

/**
 * Translate one import's staging rows into catalog writes.
 * This is plain code for USDA. It does not write, and it does not guess a
 * missing amount, category, or portion. Callers write nutrient definitions
 * first, then foods in bounded groups.
 */
export function buildUsdaTranslationPlan(
  rows: UsdaStagingRows,
  options: UsdaTranslationOptions,
): UsdaTranslationPlan {
  const foodsById = indexFoods(rows.foods);
  const published = new Set(
    rows.foods
      .filter((food) => publishes(food.dataType, options.includeBranded))
      .map((food) => food.fdcId),
  );
  const categories = indexBy(rows.foodCategories, (row) => row.usdaId);
  const measures = indexBy(rows.measureUnits, (row) => row.usdaId);
  const nutrients = indexBy(rows.nutrients, (row) => row.usdaId);
  const branded = indexBy(rows.brandedFoods, (row) => row.fdcId);
  assertReferences(rows, foodsById);

  const nutrientPlans = new Map<string, PlannedNutrient>();
  const foods: PlannedFood[] = [];
  const nutrientsByFood = groupByFdcId(rows.foodNutrients);
  const portionsByFood = groupByFdcId(rows.foodPortions);

  for (const food of rows.foods) {
    if (!published.has(food.fdcId)) {
      continue;
    }
    const category = categoryFor(food, categories, branded);
    const brand = brandFor(food, branded, options.includeBranded);
    const foodNutrients = nutrientsForFood(
      food.fdcId,
      nutrientsByFood.get(food.fdcId) ?? [],
      nutrients,
      nutrientPlans,
    );
    const portions = portionsForFood(
      food.fdcId,
      portionsByFood.get(food.fdcId) ?? [],
      measures,
    );
    foods.push(
      plannedUsdaFood(
        food,
        category,
        brand,
        foodNutrients,
        portions,
        categories,
        branded,
      ),
    );
  }

  addParentNutrients(nutrientPlans);

  return {
    source: 'USDA_FDC',
    nutrients: sortNutrientPlans(nutrientPlans),
    foods,
  };
}

export interface UsdaTranslationLookups {
  nutrients: readonly UsdaNutrientRow[];
  foodCategories: readonly UsdaFoodCategoryRow[];
  measureUnits: readonly UsdaMeasureUnitRow[];
}

export interface UsdaTranslationGroup {
  foods: readonly UsdaFoodRow[];
  foodNutrients: readonly UsdaFoodNutrientRow[];
  foodPortions: readonly UsdaFoodPortionRow[];
  brandedFoods: readonly UsdaBrandedFoodRow[];
}

/**
 * Translate one bounded group of staged USDA foods.
 * Nutrient definitions accumulate in `nutrientPlans` across groups.
 */
export function translateUsdaFoodGroup(
  group: UsdaTranslationGroup,
  lookups: UsdaTranslationLookups,
  options: UsdaTranslationOptions,
  nutrientPlans: Map<string, PlannedNutrient>,
): PlannedFood[] {
  const categories = indexBy(lookups.foodCategories, (row) => row.usdaId);
  const measures = indexBy(lookups.measureUnits, (row) => row.usdaId);
  const nutrients = indexBy(lookups.nutrients, (row) => row.usdaId);
  const branded = indexBy(group.brandedFoods, (row) => row.fdcId);
  const nutrientsByFood = groupByFdcId(group.foodNutrients);
  const portionsByFood = groupByFdcId(group.foodPortions);
  const foods: PlannedFood[] = [];
  for (const food of group.foods) {
    assertKnownDataType(food);
    if (!publishes(food.dataType, options.includeBranded)) {
      continue;
    }
    const category = categoryFor(food, categories, branded);
    const brand = brandFor(food, branded, options.includeBranded);
    foods.push(
      plannedUsdaFood(
        food,
        category,
        brand,
        nutrientsForFood(
          food.fdcId,
          nutrientsByFood.get(food.fdcId) ?? [],
          nutrients,
          nutrientPlans,
        ),
        portionsForFood(
          food.fdcId,
          portionsByFood.get(food.fdcId) ?? [],
          measures,
        ),
        categories,
        branded,
      ),
    );
  }
  return foods;
}

export function finalizeUsdaNutrientPlans(
  nutrientPlans: Map<string, PlannedNutrient>,
): PlannedNutrient[] {
  addParentNutrients(nutrientPlans);
  return sortNutrientPlans(nutrientPlans);
}

function sortNutrientPlans(
  nutrientPlans: Map<string, PlannedNutrient>,
): PlannedNutrient[] {
  return [...nutrientPlans.values()].sort((left, right) => {
    if (left.displayOrder !== right.displayOrder) {
      return left.displayOrder - right.displayOrder;
    }
    return left.code.localeCompare(right.code);
  });
}

function assertKnownDataType(food: UsdaFoodRow): void {
  const known = new Set<string>(USDA_KNOWN_DATA_TYPES);
  if (!known.has(food.dataType)) {
    throw new NutritionIngestionError(
      `USDA food ${food.fdcId} has unknown data_type "${food.dataType}".`,
    );
  }
}

function indexFoods(foods: readonly UsdaFoodRow[]): Map<string, UsdaFoodRow> {
  const byId = new Map<string, UsdaFoodRow>();
  for (const food of foods) {
    assertKnownDataType(food);
    byId.set(food.fdcId, food);
  }
  return byId;
}

function publishes(dataType: string, includeBranded: boolean): boolean {
  if (USDA_DEFAULT_DATA_TYPES.some((candidate) => candidate === dataType)) {
    return true;
  }
  return includeBranded && dataType === USDA_BRANDED_DATA_TYPE;
}

function groupByFdcId<T extends { fdcId: string }>(
  rows: readonly T[],
): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    const list = grouped.get(row.fdcId);
    if (list === undefined) {
      grouped.set(row.fdcId, [row]);
    } else {
      list.push(row);
    }
  }
  return grouped;
}

function indexBy<T>(
  rows: readonly T[],
  idOf: (row: T) => string,
): Map<string, T> {
  const map = new Map<string, T>();
  for (const row of rows) {
    map.set(idOf(row), row);
  }
  return map;
}

function assertReferences(
  rows: UsdaStagingRows,
  foods: ReadonlyMap<string, UsdaFoodRow>,
): void {
  for (const row of rows.foodNutrients) {
    if (!foods.has(row.fdcId)) {
      throw new NutritionIngestionError(
        `USDA food_nutrient.csv row ${row.usdaId} references fdc_id "${row.fdcId}", which is not in food.csv.`,
      );
    }
  }
  for (const row of rows.foodPortions) {
    if (!foods.has(row.fdcId)) {
      throw new NutritionIngestionError(
        `USDA food_portion.csv row ${row.usdaId} references fdc_id "${row.fdcId}", which is not in food.csv.`,
      );
    }
  }
  for (const row of rows.brandedFoods) {
    if (!foods.has(row.fdcId)) {
      throw new NutritionIngestionError(
        `USDA branded_food.csv fdc_id "${row.fdcId}" is not in food.csv.`,
      );
    }
  }
}

function plannedUsdaFood(
  food: UsdaFoodRow,
  category: string | null,
  brand: string | null,
  nutrients: PlannedFoodNutrient[],
  portions: PlannedPortion[],
  categories: ReadonlyMap<string, UsdaFoodCategoryRow>,
  branded: ReadonlyMap<string, UsdaBrandedFoodRow>,
): PlannedFood {
  const name = boundedText(
    food.description,
    `USDA food ${food.fdcId} description`,
  );
  const categoryCode =
    food.foodCategoryId ??
    (branded.get(food.fdcId)?.brandedFoodCategory === undefined ||
    branded.get(food.fdcId)?.brandedFoodCategory === null
      ? null
      : `branded:${branded.get(food.fdcId)?.brandedFoodCategory}`);
  const categoryRow =
    food.foodCategoryId === null
      ? undefined
      : categories.get(food.foodCategoryId);
  return {
    sourceId: food.fdcId,
    name,
    category,
    brand,
    isPackaged: food.dataType === USDA_BRANDED_DATA_TYPE,
    sourceDataset: food.dataType,
    rawPayloadHash: hashFoodPayload({
      fdcId: food.fdcId,
      dataType: food.dataType,
      description: food.description,
      foodCategoryId: food.foodCategoryId,
      publicationDate: food.publicationDate,
    }),
    transformations: ['usda-fdc', 'canonical-nutrients', 'per-100g'],
    identifiers: [
      { sourceLocalKey: 'fdc_id', scheme: 'fdc_id', value: food.fdcId },
    ],
    classification:
      category === null || categoryCode === null
        ? null
        : {
            sourceLocalKey: 'category',
            schemeCode: USDA_FOOD_CATEGORY_SCHEME,
            termCode: categoryRow?.code ?? categoryCode,
            termName: category,
          },
    nutrients,
    portions,
  };
}

function categoryFor(
  food: UsdaFoodRow,
  categories: ReadonlyMap<string, UsdaFoodCategoryRow>,
  branded: ReadonlyMap<string, UsdaBrandedFoodRow>,
): string | null {
  if (food.foodCategoryId !== null) {
    const category = categories.get(food.foodCategoryId);
    if (category === undefined) {
      throw new NutritionIngestionError(
        `USDA food ${food.fdcId} food_category_id "${food.foodCategoryId}" was not in food_category.csv.`,
      );
    }
    return boundedText(
      category.description,
      `USDA food ${food.fdcId} category`,
    );
  }
  const brandedCategory = branded.get(food.fdcId)?.brandedFoodCategory ?? null;
  if (brandedCategory === null) {
    return null;
  }
  return boundedText(brandedCategory, `USDA food ${food.fdcId} category`);
}

function brandFor(
  food: UsdaFoodRow,
  branded: ReadonlyMap<string, UsdaBrandedFoodRow>,
  includeBranded: boolean,
): string | null {
  if (!includeBranded || food.dataType !== USDA_BRANDED_DATA_TYPE) {
    return null;
  }
  const name = branded.get(food.fdcId)?.brandName ?? null;
  if (name === null) {
    return null;
  }
  return boundedText(name, `USDA food ${food.fdcId} brand`);
}

function nutrientsForFood(
  fdcId: string,
  rows: readonly UsdaFoodNutrientRow[],
  definitions: ReadonlyMap<string, UsdaNutrientRow>,
  plans: Map<string, PlannedNutrient>,
): PlannedFoodNutrient[] {
  const used = new Set<string>();
  const usedCalorieNbrs = new Set<string>();
  const planned: PlannedFoodNutrient[] = [];
  let calorie: { preference: number; amount: string } | null = null;
  let calorieIndex: number | null = null;

  for (const row of rows) {
    if (row.fdcId !== fdcId) {
      continue;
    }
    if (row.amount === null) {
      continue;
    }
    const definition = definitions.get(row.nutrientId);
    if (definition === undefined) {
      throw new NutritionIngestionError(
        `USDA food ${fdcId} nutrient_id "${row.nutrientId}" was not in nutrient.csv.`,
      );
    }
    const sourceNbr = sourceNutrientNbr(definition);
    const amount = nutrientAmount(
      row.amount,
      `USDA food ${fdcId} nutrient ${sourceNbr} amount`,
    );
    if (amount === null) {
      continue;
    }
    if (
      definition.nutrientNbr !== null &&
      isCalorieUsdaNbr(definition.nutrientNbr)
    ) {
      if (usedCalorieNbrs.has(definition.nutrientNbr)) {
        throw new NutritionIngestionError(
          `USDA food ${fdcId} lists nutrient ${definition.nutrientNbr} more than once.`,
        );
      }
      usedCalorieNbrs.add(definition.nutrientNbr);
      rememberNutrient(plans, plannedNutrient(definition));
      if (calorieIndex === null) {
        calorieIndex = planned.length;
      }
      const preference = caloriePreference(definition.nutrientNbr);
      if (calorie === null || preference < calorie.preference) {
        calorie = { preference, amount };
      }
      continue;
    }
    const next = plannedNutrient(definition);
    if (used.has(next.code)) {
      throw new NutritionIngestionError(
        `USDA food ${fdcId} lists nutrient ${next.code} more than once.`,
      );
    }
    used.add(next.code);
    rememberNutrient(plans, next);
    planned.push({ code: next.code, amountPer100g: amount });
  }

  if (calorie !== null) {
    planned.splice(calorieIndex ?? planned.length, 0, {
      code: 'calories',
      amountPer100g: calorie.amount,
    });
  }
  return planned;
}

function plannedNutrient(definition: UsdaNutrientRow): PlannedNutrient {
  const mapped =
    definition.nutrientNbr === null
      ? undefined
      : canonicalNutrientByUsdaNbr(definition.nutrientNbr);
  if (mapped !== undefined) {
    return {
      code: mapped.code,
      name: mapped.name,
      unit: mapped.unit,
      displayTier: mapped.displayTier,
      parentCode: mapped.parentCode,
      displayOrder: mapped.displayOrder,
      legacyCodes: mapped.usdaNbrs,
    };
  }
  const code = nutrientCode(definition);
  return {
    code,
    name: boundedText(
      definition.name,
      `USDA nutrient ${definition.usdaId} name`,
    ),
    unit: boundedText(
      normalizeNutrientUnit(definition.unitName),
      `USDA nutrient ${definition.usdaId} unit`,
    ),
    displayTier: 'detailed',
    parentCode: null,
    displayOrder: unmappedNutrientOrder(definition.rank, code),
    legacyCodes:
      definition.nutrientNbr === null ? [] : [definition.nutrientNbr],
  };
}

function rememberNutrient(
  plans: Map<string, PlannedNutrient>,
  next: PlannedNutrient,
): void {
  const existing = plans.get(next.code);
  if (existing === undefined) {
    plans.set(next.code, next);
    return;
  }
  if (existing.name !== next.name || existing.unit !== next.unit) {
    throw new NutritionIngestionError(
      `USDA nutrient ${next.code} is defined as both ${existing.name} (${existing.unit}) and ${next.name} (${next.unit}).`,
    );
  }
}

function addParentNutrients(plans: Map<string, PlannedNutrient>): void {
  const pending = [...plans.values()];
  for (const nutrient of pending) {
    let parentCode = nutrient.parentCode;
    while (parentCode !== null) {
      if (!plans.has(parentCode)) {
        const parent = canonicalNutrientByCode(parentCode);
        if (parent === undefined) {
          throw new NutritionIngestionError(
            `Canonical nutrient ${nutrient.code} names unknown parent ${parentCode}.`,
          );
        }
        plans.set(parent.code, {
          code: parent.code,
          name: parent.name,
          unit: parent.unit,
          displayTier: parent.displayTier,
          parentCode: parent.parentCode,
          displayOrder: parent.displayOrder,
          legacyCodes: parent.usdaNbrs,
        });
      }
      parentCode = plans.get(parentCode)?.parentCode ?? null;
    }
  }
}

function sourceNutrientNbr(definition: UsdaNutrientRow): string {
  return definition.nutrientNbr ?? `FDC-${definition.usdaId}`;
}

function nutrientCode(definition: UsdaNutrientRow): string {
  const raw = sourceNutrientNbr(definition);
  if (!NUTRIENT_CODE.test(raw)) {
    throw new NutritionIngestionError(
      `USDA nutrient ${definition.usdaId} nutrient_nbr "${definition.nutrientNbr ?? ''}" cannot be a Vita nutrient code.`,
    );
  }
  return raw;
}

function portionsForFood(
  fdcId: string,
  rows: readonly UsdaFoodPortionRow[],
  measures: ReadonlyMap<string, UsdaMeasureUnitRow>,
): PlannedPortion[] {
  const mine = rows.slice().sort(comparePortions);
  return mine.map((row, position) => {
    const unit =
      row.measureUnitId === null
        ? null
        : (measures.get(row.measureUnitId) ??
          missingMeasure(fdcId, row.usdaId, row.measureUnitId));
    const unitName = unit === null ? null : unit.name;
    const volume = volumeFor(fdcId, row, unitName);
    if (row.gramWeight === null) {
      throw new NutritionIngestionError(
        `USDA food ${fdcId} portion ${row.usdaId} has no gram_weight.`,
      );
    }
    const gramWeight = decimalValue(
      row.gramWeight,
      `USDA food ${fdcId} portion ${row.usdaId} gram_weight`,
    );
    if (!isPositiveDecimal(gramWeight)) {
      throw new NutritionIngestionError(
        `USDA food ${fdcId} portion ${row.usdaId} gram_weight must be greater than zero.`,
      );
    }
    return {
      position,
      description: portionDescription(fdcId, row, unitName),
      gramWeight,
      volumeAmount: volume?.amount ?? null,
      volumeUnit: volume?.unit ?? null,
    };
  });
}

function missingMeasure(
  fdcId: string,
  portionId: string,
  measureUnitId: string,
): never {
  throw new NutritionIngestionError(
    `USDA food ${fdcId} portion ${portionId} measure_unit_id "${measureUnitId}" was not in measure_unit.csv.`,
  );
}

function comparePortions(
  left: UsdaFoodPortionRow,
  right: UsdaFoodPortionRow,
): number {
  const seq = sequenceRank(left.seqNum) - sequenceRank(right.seqNum);
  if (seq !== 0) {
    return seq;
  }
  return left.usdaId.localeCompare(right.usdaId, undefined, { numeric: true });
}

function sequenceRank(seqNum: string | null): number {
  if (seqNum === null || !/^[0-9]{1,10}$/.test(seqNum)) {
    return Number.POSITIVE_INFINITY;
  }
  return Number(seqNum);
}

function volumeFor(
  fdcId: string,
  row: UsdaFoodPortionRow,
  unitName: string | null,
): { amount: string; unit: VolumeUnitId } | null {
  if (unitName === null) {
    return null;
  }
  const unit = VOLUME_BY_MEASURE_NAME[unitName.toLowerCase()];
  if (unit === undefined || row.amount === null) {
    return null;
  }
  const amount = decimalValue(
    row.amount,
    `USDA food ${fdcId} portion ${row.usdaId} amount`,
  );
  if (!isPositiveDecimal(amount)) {
    return null;
  }
  return { amount, unit };
}

function portionDescription(
  fdcId: string,
  row: UsdaFoodPortionRow,
  unitName: string | null,
): string {
  const text = row.portionDescription;
  const modifier = row.modifier;
  let description: string | null = null;
  if (text !== null && modifier !== null && !containsText(text, modifier)) {
    description = `${text}, ${modifier}`;
  } else if (text !== null) {
    description = text;
  } else if (modifier !== null) {
    description = modifier;
  } else if (
    row.amount !== null &&
    unitName !== null &&
    unitName.toLowerCase() !== 'undetermined'
  ) {
    const amount = decimalValue(
      row.amount,
      `USDA food ${fdcId} portion ${row.usdaId} amount`,
    );
    description = `${amount} ${unitName}`;
  }
  if (description === null) {
    throw new NutritionIngestionError(
      `USDA food ${fdcId} portion ${row.usdaId} has no description.`,
    );
  }
  return boundedText(description, `USDA food ${fdcId} portion ${row.usdaId}`);
}

function containsText(text: string, piece: string): boolean {
  return text.toLowerCase().includes(piece.toLowerCase());
}

function decimalValue(raw: string, label: string): string {
  try {
    return normalizeDecimal(raw);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Invalid decimal.';
    throw new NutritionIngestionError(`${label}: ${message}`);
  }
}

function nutrientAmount(raw: string, label: string): string | null {
  try {
    return normalizeNutrientAmount(raw);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Invalid decimal.';
    throw new NutritionIngestionError(`${label}: ${message}`);
  }
}

function boundedText(value: string, label: string): string {
  if (value.length > TEXT_MAX) {
    throw new NutritionIngestionError(
      `${label} is longer than ${TEXT_MAX} characters.`,
    );
  }
  return value;
}
