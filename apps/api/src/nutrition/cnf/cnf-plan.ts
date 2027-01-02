import type { VolumeUnitId } from '@vita/units';
import {
  canonicalNutrientByCode,
  unmappedNutrientOrder,
} from '../canonical-nutrients.js';
import type {
  CatalogTranslationPlan,
  PlannedFood,
  PlannedFoodAlias,
  PlannedFoodNutrient,
  PlannedNutrient,
  PlannedPortion,
} from '../catalog-plan.js';
import { CNF_FOOD_GROUP_SCHEME } from '../catalog-plan.js';
import { hashFoodPayload } from '../food-payload-hash.js';
import { isPositiveDecimal, normalizeNutrientAmount } from '../decimal.js';
import { NutritionIngestionError } from '../nutrition-ingestion.error.js';
import type {
  CnfFoodGroupRow,
  CnfFoodRow,
  CnfMeasureNameRow,
  CnfMeasureWeightRow,
  CnfNutrientAmountRow,
  CnfNutrientRow,
  CnfStagingRows,
} from './cnf-layout.js';
import {
  canonicalNutrientForCnf,
  CNF_CALORIE_CODE,
  CNF_IU_PER_VITAMIN_D_MCG,
  CNF_KJ_PER_KCAL,
  CNF_KILOJOULE_CODE,
  CNF_VITAMIN_D_IU_CODE,
  CNF_VITAMIN_D_MCG_CODE,
  normalizeCnfNutrientUnit,
  unmappedCnfNutrientCode,
} from './cnf-nutrient-map.js';

const TEXT_MAX = 2000;
const NUTRIENT_CODE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const USER_DEFINED_MEASURE = '6';
const REFUSE_MEASURE = '3';
const YIELD_MEASURE = '9';

const VOLUME_MEASURE =
  /^\s*(\d+(?:\.\d+)?)\s*(ml|millilitres?|milliliters?|l|litres?|liters?|cups?|tablespoons?|tbsp|teaspoons?|tsp)\b(?:\s*,?\s*[A-Za-z][A-Za-z ,-]*)?\s*$/i;

export interface CnfTranslationPlan extends CatalogTranslationPlan {
  source: 'CNF';
}

/**
 * Translate one CNF import's staging rows into catalog writes.
 * Rejected foods and portions are omitted. A missing required layout still
 * fails before this function runs.
 */
export function buildCnfTranslationPlan(
  rows: CnfStagingRows,
): CnfTranslationPlan {
  const groups = indexBy(rows.foodGroups, (row) => row.foodGroupCode);
  const nutrients = indexBy(rows.nutrients, (row) => row.nutrientCode);
  const measures = indexBy(rows.measureNames, (row) => row.measureCode);
  const amountsByFood = groupBy(rows.nutrientAmounts, (row) => row.foodCode);
  const portionsByFood = groupBy(rows.measureWeights, (row) => row.foodCode);
  const nutrientPlans = new Map<string, PlannedNutrient>();
  const foods: PlannedFood[] = [];

  for (const food of rows.foods) {
    if (food.foodDescriptionEn.trim() === '') {
      continue;
    }
    const category = categoryFor(food, groups);
    if (category === undefined) {
      continue;
    }
    const name = boundedText(
      food.foodDescriptionEn,
      `CNF food ${food.foodCode} Food_Description_EN`,
    );
    foods.push({
      sourceId: food.foodCode,
      name,
      description: null,
      scientificName:
        food.scientificName === null || food.scientificName.trim() === ''
          ? null
          : boundedText(
              food.scientificName,
              `CNF food ${food.foodCode} ScientificName`,
            ),
      category,
      brand: null,
      isPackaged: false,
      rawPayloadHash: hashFoodPayload({
        foodCode: food.foodCode,
        foodDescriptionEn: food.foodDescriptionEn,
        foodDescriptionFr: food.foodDescriptionFr,
        alternateDescriptionEn: food.alternateDescriptionEn,
        alternateDescriptionFr: food.alternateDescriptionFr,
        scientificName: food.scientificName,
        cnfFoodGroupCode: food.cnfFoodGroupCode,
      }),
      transformations: ['cnf', 'canonical-nutrients', 'per-100g'],
      identifiers: [
        {
          sourceLocalKey: 'cnf_food_code',
          scheme: 'cnf_food_code',
          value: food.foodCode,
        },
      ],
      aliases: cnfAliases(food),
      classification:
        food.cnfFoodGroupCode === null || category === null
          ? null
          : {
              sourceLocalKey: 'food_group',
              schemeCode: CNF_FOOD_GROUP_SCHEME,
              termCode: food.cnfFoodGroupCode,
              termName: category,
            },
      nutrients: nutrientsForFood(
        food.foodCode,
        amountsByFood.get(food.foodCode) ?? [],
        nutrients,
        nutrientPlans,
      ),
      portions: portionsForFood(
        food.foodCode,
        portionsByFood.get(food.foodCode) ?? [],
        measures,
      ),
    });
  }

  addParentNutrients(nutrientPlans);

  return {
    source: 'CNF',
    nutrients: [...nutrientPlans.values()].sort((left, right) => {
      if (left.displayOrder !== right.displayOrder) {
        return left.displayOrder - right.displayOrder;
      }
      return left.code.localeCompare(right.code);
    }),
    foods,
  };
}

export function cnfVolumeForMeasure(
  description: string,
): { amount: string; unit: VolumeUnitId } | null {
  const match = VOLUME_MEASURE.exec(description);
  if (match === null) {
    return null;
  }
  const amount = roundedDecimal(match[1] ?? '');
  if (amount === null || !isPositiveDecimal(amount)) {
    return null;
  }
  const unit = volumeUnit(match[2] ?? '');
  if (unit === null) {
    return null;
  }
  return { amount, unit };
}

function cnfAliases(food: CnfFoodRow): PlannedFoodAlias[] {
  const aliases: PlannedFoodAlias[] = [];
  pushAlias(
    aliases,
    food.foodDescriptionFr,
    'description_fr',
    'translation',
    'fr',
    `CNF food ${food.foodCode} Food_Description_FR`,
  );
  pushAlias(
    aliases,
    food.alternateDescriptionEn,
    'alternate_en',
    'alternate',
    'en',
    `CNF food ${food.foodCode} Alternate_Description_EN`,
  );
  pushAlias(
    aliases,
    food.alternateDescriptionFr,
    'alternate_fr',
    'alternate',
    'fr',
    `CNF food ${food.foodCode} Alternate_Description_FR`,
  );
  return aliases;
}

function pushAlias(
  aliases: PlannedFoodAlias[],
  value: string | null,
  sourceLocalKey: string,
  aliasType: string,
  locale: string,
  label: string,
): void {
  if (value === null || value.trim() === '') {
    return;
  }
  aliases.push({
    sourceLocalKey,
    alias: boundedText(value, label),
    aliasType,
    locale,
  });
}

function categoryFor(
  food: CnfFoodRow,
  groups: ReadonlyMap<string, CnfFoodGroupRow>,
): string | null | undefined {
  if (food.cnfFoodGroupCode === null) {
    return null;
  }
  const group = groups.get(food.cnfFoodGroupCode);
  if (group === undefined) {
    return undefined;
  }
  return boundedText(
    group.descriptionEn,
    `CNF food ${food.foodCode} food group`,
  );
}

function nutrientsForFood(
  foodCode: string,
  rows: readonly CnfNutrientAmountRow[],
  definitions: ReadonlyMap<string, CnfNutrientRow>,
  plans: Map<string, PlannedNutrient>,
): PlannedFoodNutrient[] {
  const amounts = new Map<string, string>();
  for (const row of rows) {
    if (row.foodCode !== foodCode) {
      continue;
    }
    const definition = definitions.get(row.nutrientCode);
    if (definition === undefined) {
      continue;
    }
    if (row.nutrientAmount === null) {
      continue;
    }
    const amount = nutrientAmount(
      row.nutrientAmount,
      `CNF food ${foodCode} nutrient ${row.nutrientCode} amount`,
    );
    if (amount === null) {
      continue;
    }
    amounts.set(row.nutrientCode, amount);
    rememberNutrient(plans, plannedNutrient(definition));
  }

  const planned: PlannedFoodNutrient[] = [];
  const used = new Set<string>();
  const calorie = calorieAmount(amounts);
  if (calorie !== null) {
    planned.push({ code: 'calories', amountPer100g: calorie });
    used.add('calories');
    const calorieDefinition = definitions.get(CNF_CALORIE_CODE);
    if (calorieDefinition !== undefined) {
      rememberNutrient(plans, plannedNutrient(calorieDefinition));
    } else {
      const canonical = canonicalNutrientByCode('calories');
      if (canonical !== undefined) {
        rememberNutrient(plans, {
          code: canonical.code,
          name: canonical.name,
          unit: canonical.unit,
          displayTier: canonical.displayTier,
          parentCode: canonical.parentCode,
          displayOrder: canonical.displayOrder,
          legacyCodes: [],
        });
      }
    }
  }

  const vitaminD = vitaminDAmount(amounts);
  if (vitaminD !== null) {
    planned.push({ code: 'vitamin_d', amountPer100g: vitaminD });
    used.add('vitamin_d');
    const mcgDefinition = definitions.get(CNF_VITAMIN_D_MCG_CODE);
    if (mcgDefinition !== undefined) {
      rememberNutrient(plans, plannedNutrient(mcgDefinition));
    } else {
      const canonical = canonicalNutrientByCode('vitamin_d');
      if (canonical !== undefined) {
        rememberNutrient(plans, {
          code: canonical.code,
          name: canonical.name,
          unit: canonical.unit,
          displayTier: canonical.displayTier,
          parentCode: canonical.parentCode,
          displayOrder: canonical.displayOrder,
          legacyCodes: [],
        });
      }
    }
  }

  for (const [cnfCode, amount] of amounts) {
    if (cnfCode === CNF_CALORIE_CODE) {
      continue;
    }
    if (cnfCode === CNF_VITAMIN_D_MCG_CODE) {
      continue;
    }
    const definition = definitions.get(cnfCode);
    if (definition === undefined) {
      continue;
    }
    const next = plannedNutrient(definition);
    if (used.has(next.code)) {
      continue;
    }
    used.add(next.code);
    planned.push({ code: next.code, amountPer100g: amount });
  }
  return planned;
}

function calorieAmount(amounts: ReadonlyMap<string, string>): string | null {
  const kcal = amounts.get(CNF_CALORIE_CODE);
  if (kcal !== undefined) {
    return kcal;
  }
  const kj = amounts.get(CNF_KILOJOULE_CODE);
  if (kj === undefined) {
    return null;
  }
  return divideDecimal(
    kj,
    CNF_KJ_PER_KCAL.numerator,
    CNF_KJ_PER_KCAL.denominator,
  );
}

function vitaminDAmount(amounts: ReadonlyMap<string, string>): string | null {
  const mcg = amounts.get(CNF_VITAMIN_D_MCG_CODE);
  if (mcg !== undefined) {
    return mcg;
  }
  const iu = amounts.get(CNF_VITAMIN_D_IU_CODE);
  if (iu === undefined) {
    return null;
  }
  return divideDecimal(iu, CNF_IU_PER_VITAMIN_D_MCG, 1n);
}

function plannedNutrient(definition: CnfNutrientRow): PlannedNutrient {
  const mapped = canonicalNutrientForCnf(
    definition.nutrientCode,
    definition.nutrientUnit,
  );
  if (mapped !== undefined) {
    return {
      code: mapped.code,
      name: mapped.name,
      unit: mapped.unit,
      displayTier: mapped.displayTier,
      parentCode: mapped.parentCode,
      displayOrder: mapped.displayOrder,
      legacyCodes: [],
    };
  }
  const code = unmappedCnfNutrientCode(definition.nutrientCode);
  if (!NUTRIENT_CODE.test(code)) {
    throw new NutritionIngestionError(
      `CNF nutrient ${definition.nutrientCode} cannot be a Vita nutrient code.`,
    );
  }
  return {
    code,
    name: boundedText(
      definition.nutrientNameEn,
      `CNF nutrient ${definition.nutrientCode} name`,
    ),
    unit: boundedText(
      normalizeCnfNutrientUnit(definition.nutrientUnit),
      `CNF nutrient ${definition.nutrientCode} unit`,
    ),
    displayTier: 'detailed',
    parentCode: null,
    displayOrder: unmappedNutrientOrder(null, definition.nutrientCode),
    legacyCodes: [],
  };
}

function portionsForFood(
  foodCode: string,
  rows: readonly CnfMeasureWeightRow[],
  measures: ReadonlyMap<string, CnfMeasureNameRow>,
): PlannedPortion[] {
  const planned: PlannedPortion[] = [];
  const ordered = rows.slice().sort((left, right) => {
    const type = left.measureTypeCode.localeCompare(right.measureTypeCode);
    if (type !== 0) {
      return type;
    }
    return left.measureCode.localeCompare(right.measureCode, undefined, {
      numeric: true,
    });
  });
  for (const row of ordered) {
    if (
      row.measureTypeCode === REFUSE_MEASURE ||
      row.measureTypeCode === YIELD_MEASURE
    ) {
      continue;
    }
    if (row.measureTypeCode !== USER_DEFINED_MEASURE) {
      continue;
    }
    const measure = measures.get(row.measureCode);
    if (measure === undefined) {
      continue;
    }
    if (row.measureWeightConversion === null) {
      continue;
    }
    const gramWeight = roundedDecimal(row.measureWeightConversion);
    if (gramWeight === null || !isPositiveDecimal(gramWeight)) {
      continue;
    }
    const volume = cnfVolumeForMeasure(measure.descriptionEn);
    planned.push({
      position: planned.length,
      description: boundedText(
        measure.descriptionEn,
        `CNF food ${foodCode} measure ${row.measureCode}`,
      ),
      gramWeight,
      volumeAmount: volume?.amount ?? null,
      volumeUnit: volume?.unit ?? null,
    });
  }
  return planned;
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
      `CNF nutrient ${next.code} is defined as both ${existing.name} (${existing.unit}) and ${next.name} (${next.unit}).`,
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
          legacyCodes: [],
        });
      }
      parentCode = plans.get(parentCode)?.parentCode ?? null;
    }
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

function roundedDecimal(raw: string): string | null {
  try {
    return normalizeNutrientAmount(raw);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Invalid decimal.';
    throw new NutritionIngestionError(`CNF decimal "${raw}": ${message}`);
  }
}

function divideDecimal(
  amount: string,
  divisorNumerator: bigint,
  divisorDenominator: bigint,
): string {
  const scaled = parseScaled(amount);
  const divided = divRoundHalfUp(scaled * divisorDenominator, divisorNumerator);
  return formatScaled(divided);
}

function parseScaled(amount: string): bigint {
  const negative = amount.startsWith('-');
  const text = negative ? amount.slice(1) : amount;
  const [whole = '0', fraction = ''] = text.split('.');
  const scaled =
    BigInt(whole) * 1_000_000n + BigInt(fraction.padEnd(6, '0').slice(0, 6));
  return negative ? -scaled : scaled;
}

function divRoundHalfUp(value: bigint, divisor: bigint): bigint {
  const quotient = value / divisor;
  const remainder = value % divisor;
  if (remainder * 2n >= divisor) {
    return quotient + 1n;
  }
  return quotient;
}

function formatScaled(scaled: bigint): string {
  const whole = scaled / 1_000_000n;
  const fraction = (scaled % 1_000_000n)
    .toString()
    .padStart(6, '0')
    .replace(/0+$/, '');
  if (fraction === '') {
    return whole.toString();
  }
  return `${whole.toString()}.${fraction}`;
}

function volumeUnit(raw: string): VolumeUnitId | null {
  switch (raw.toLowerCase()) {
    case 'ml':
    case 'millilitre':
    case 'millilitres':
    case 'milliliter':
    case 'milliliters':
      return 'mL';
    case 'l':
    case 'litre':
    case 'litres':
    case 'liter':
    case 'liters':
      return 'L';
    case 'cup':
    case 'cups':
      return 'cup';
    case 'tablespoon':
    case 'tablespoons':
    case 'tbsp':
      return 'tbsp';
    case 'teaspoon':
    case 'teaspoons':
    case 'tsp':
      return 'tsp';
    default:
      return null;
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

function groupBy<T>(
  rows: readonly T[],
  idOf: (row: T) => string,
): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    const id = idOf(row);
    const list = grouped.get(id);
    if (list === undefined) {
      grouped.set(id, [row]);
    } else {
      list.push(row);
    }
  }
  return grouped;
}
