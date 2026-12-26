/**
 * Display metadata for a nutrient total.
 * `core` is the Nutrition Facts panel. `vitamin_mineral` is vitamins and
 * minerals. `detailed` is everything else, including compound breakdowns.
 */

export const NUTRIENT_DISPLAY_TIERS = [
  'core',
  'vitamin_mineral',
  'detailed',
] as const;

export type NutrientDisplayTier = (typeof NUTRIENT_DISPLAY_TIERS)[number];

export function isNutrientDisplayTier(
  value: string,
): value is NutrientDisplayTier {
  return (NUTRIENT_DISPLAY_TIERS as readonly string[]).includes(value);
}

export interface NutrientDisplayMetadata {
  displayTier: NutrientDisplayTier;
  parentCode: string | null;
  displayOrder: number;
}

/** Fallback when a stored snapshot or custom nutrient has no taxonomy row. */
export const DEFAULT_NUTRIENT_DISPLAY: NutrientDisplayMetadata = {
  displayTier: 'detailed',
  parentCode: null,
  displayOrder: 100000,
};

/**
 * Canonical core codes, plus the USDA numbers and legacy catalog codes that
 * still appear on older foods and tests.
 */
const CORE_NUTRIENT_CODES = new Set([
  'calories',
  'total_fat',
  'saturated_fat',
  'trans_fat',
  'cholesterol',
  'sodium',
  'total_carbohydrates',
  'dietary_fiber',
  'total_sugars',
  'added_sugars',
  'protein',
  'enerc_kcal',
  'enerc',
  'procnt',
  'fat',
  'chocdf',
  'fibtg',
  'sugar',
  'fasat',
  'fatrn',
  'chole',
  'na',
  '208',
  '957',
  '958',
  '203',
  '204',
  '205',
  '291',
  '269',
  '539',
  '606',
  '605',
  '601',
  '307',
]);

export function isCoreNutrientCode(code: string): boolean {
  return CORE_NUTRIENT_CODES.has(code.trim().toLowerCase());
}

export function isUsdaNutrientNumber(code: string): boolean {
  return /^[0-9]+(?:\.[0-9]+)?$/.test(code.trim());
}

/**
 * Missing this nutrient is an actionable calculation gap.
 * Vitamins, minerals, detailed compounds, and unmapped USDA numbers are not.
 * Unclassified custom codes still count, so a missing custom macro is reported.
 */
export function isCoreWarningNutrient(
  code: string,
  displayTier?: NutrientDisplayTier | null,
): boolean {
  if (displayTier === 'core' || isCoreNutrientCode(code)) {
    return true;
  }
  if (
    displayTier === 'vitamin_mineral' ||
    displayTier === 'detailed' ||
    isCanonicalNonCoreNutrientCode(code)
  ) {
    return false;
  }
  return !isUsdaNutrientNumber(code);
}

const CANONICAL_NON_CORE_CODES = new Set([
  'monounsaturated_fat',
  'polyunsaturated_fat',
  'vitamin_a_rae',
  'retinol',
  'beta_carotene',
  'alpha_carotene',
  'beta_cryptoxanthin',
  'vitamin_c',
  'vitamin_d',
  'vitamin_d2',
  'vitamin_d3',
  'vitamin_e',
  'vitamin_k',
  'vitamin_k1',
  'vitamin_k2',
  'thiamin',
  'riboflavin',
  'niacin',
  'pantothenic_acid',
  'vitamin_b6',
  'folate_dfe',
  'food_folate',
  'folic_acid',
  'vitamin_b12',
  'choline',
  'calcium',
  'iron',
  'magnesium',
  'phosphorus',
  'potassium',
  'zinc',
  'copper',
  'manganese',
  'selenium',
  'fluoride',
  'iodine',
  'energy_kj',
  'water',
  'ash',
  'alcohol',
  'caffeine',
  'theobromine',
  'starch',
  'sucrose',
  'glucose',
  'fructose',
  'lactose',
  'maltose',
  'galactose',
  'ala',
  'epa',
  'dha',
  'dpa',
  'vitamin_a_iu',
  'vitamin_d_iu',
  'folate_total',
  'vitamin_k_dihydro',
  'lutein_zeaxanthin',
  'lycopene',
  'tryptophan',
  'threonine',
  'isoleucine',
  'leucine',
  'lysine',
  'methionine',
  'cystine',
  'phenylalanine',
  'tyrosine',
  'valine',
  'arginine',
  'histidine',
  'alanine',
  'aspartic_acid',
  'glutamic_acid',
  'glycine',
  'proline',
  'serine',
  'hydroxyproline',
  'cysteine',
]);

function isCanonicalNonCoreNutrientCode(code: string): boolean {
  return CANONICAL_NON_CORE_CODES.has(code.trim().toLowerCase());
}

export function compareNutrientDisplay(
  left: {
    readonly displayOrder: number;
    readonly name: string;
    readonly code: string;
  },
  right: {
    readonly displayOrder: number;
    readonly name: string;
    readonly code: string;
  },
): number {
  if (left.displayOrder !== right.displayOrder) {
    return left.displayOrder - right.displayOrder;
  }
  const byName = left.name.localeCompare(right.name);
  if (byName !== 0) {
    return byName;
  }
  return left.code.localeCompare(right.code);
}

export function readNutrientDisplayMetadata(value: {
  readonly displayTier?: unknown;
  readonly parentCode?: unknown;
  readonly displayOrder?: unknown;
}): NutrientDisplayMetadata {
  const displayTier =
    typeof value.displayTier === 'string' &&
    isNutrientDisplayTier(value.displayTier)
      ? value.displayTier
      : DEFAULT_NUTRIENT_DISPLAY.displayTier;
  const parentCode =
    typeof value.parentCode === 'string' && value.parentCode.trim().length > 0
      ? value.parentCode
      : null;
  const displayOrder =
    typeof value.displayOrder === 'number' &&
    Number.isFinite(value.displayOrder)
      ? value.displayOrder
      : DEFAULT_NUTRIENT_DISPLAY.displayOrder;
  return { displayTier, parentCode, displayOrder };
}
