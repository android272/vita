/**
 * Vita's canonical nutrient taxonomy.
 *
 * USDA (and later sources) map onto these rows. Distinct chemical compounds
 * stay separate. The only measurement this table unifies is kilocalorie energy:
 * USDA 208, 957, and 958 all resolve to `calories`.
 */

export const NUTRIENT_DISPLAY_TIERS = [
  'core',
  'vitamin_mineral',
  'detailed',
] as const;

export type NutrientDisplayTier = (typeof NUTRIENT_DISPLAY_TIERS)[number];

export interface CanonicalNutrient {
  readonly code: string;
  readonly name: string;
  readonly unit: string;
  readonly displayTier: NutrientDisplayTier;
  readonly parentCode: string | null;
  readonly displayOrder: number;
  /** USDA `nutrient_nbr` values that resolve to this canonical row. */
  readonly usdaNbrs: readonly string[];
}

/** USDA kilocalorie energy numbers, in preference order. */
export const CALORIE_USDA_NBRS = ['208', '957', '958'] as const;

const CANONICAL_NUTRIENTS: readonly CanonicalNutrient[] = [
  nutrient('calories', 'Calories', 'kcal', 'core', null, 10, CALORIE_USDA_NBRS),
  nutrient('total_fat', 'Total Fat', 'g', 'core', null, 20, ['204']),
  nutrient('saturated_fat', 'Saturated Fat', 'g', 'core', 'total_fat', 21, [
    '606',
  ]),
  nutrient('trans_fat', 'Trans Fat', 'g', 'core', 'total_fat', 22, ['605']),
  nutrient(
    'monounsaturated_fat',
    'Monounsaturated Fat',
    'g',
    'detailed',
    'total_fat',
    23,
    ['645'],
  ),
  nutrient(
    'polyunsaturated_fat',
    'Polyunsaturated Fat',
    'g',
    'detailed',
    'total_fat',
    24,
    ['646'],
  ),
  nutrient('cholesterol', 'Cholesterol', 'mg', 'core', null, 30, ['601']),
  nutrient('sodium', 'Sodium', 'mg', 'core', null, 40, ['307']),
  nutrient(
    'total_carbohydrates',
    'Total Carbohydrates',
    'g',
    'core',
    null,
    50,
    ['205'],
  ),
  nutrient(
    'dietary_fiber',
    'Dietary Fiber',
    'g',
    'core',
    'total_carbohydrates',
    51,
    ['291'],
  ),
  nutrient(
    'total_sugars',
    'Total Sugars',
    'g',
    'core',
    'total_carbohydrates',
    52,
    ['269'],
  ),
  nutrient('added_sugars', 'Added Sugars', 'g', 'core', 'total_sugars', 53, [
    '539',
  ]),
  nutrient('protein', 'Protein', 'g', 'core', null, 60, ['203']),

  nutrient(
    'vitamin_a_rae',
    'Vitamin A (RAE)',
    'mcg',
    'vitamin_mineral',
    null,
    200,
    ['320'],
  ),
  nutrient(
    'retinol',
    'Retinol (preformed)',
    'mcg',
    'detailed',
    'vitamin_a_rae',
    201,
    ['319'],
  ),
  nutrient(
    'beta_carotene',
    'Beta-carotene',
    'mcg',
    'detailed',
    'vitamin_a_rae',
    202,
    ['321'],
  ),
  nutrient(
    'alpha_carotene',
    'Alpha-carotene',
    'mcg',
    'detailed',
    'vitamin_a_rae',
    203,
    ['322'],
  ),
  nutrient(
    'beta_cryptoxanthin',
    'Beta-cryptoxanthin',
    'mcg',
    'detailed',
    'vitamin_a_rae',
    204,
    ['334'],
  ),
  nutrient('vitamin_c', 'Vitamin C', 'mg', 'vitamin_mineral', null, 220, [
    '401',
  ]),
  nutrient('vitamin_d', 'Vitamin D', 'mcg', 'vitamin_mineral', null, 230, [
    '328',
  ]),
  nutrient('vitamin_d2', 'Vitamin D2', 'mcg', 'detailed', 'vitamin_d', 231, [
    '325',
  ]),
  nutrient('vitamin_d3', 'Vitamin D3', 'mcg', 'detailed', 'vitamin_d', 232, [
    '326',
  ]),
  nutrient('vitamin_e', 'Vitamin E', 'mg', 'vitamin_mineral', null, 240, [
    '323',
  ]),
  nutrient('vitamin_k', 'Vitamin K', 'mcg', 'vitamin_mineral', null, 250, []),
  nutrient('vitamin_k1', 'Vitamin K1', 'mcg', 'detailed', 'vitamin_k', 251, [
    '430',
  ]),
  nutrient('vitamin_k2', 'Vitamin K2', 'mcg', 'detailed', 'vitamin_k', 252, [
    '428',
  ]),
  nutrient('thiamin', 'Thiamin', 'mg', 'vitamin_mineral', null, 260, ['404']),
  nutrient('riboflavin', 'Riboflavin', 'mg', 'vitamin_mineral', null, 270, [
    '405',
  ]),
  nutrient('niacin', 'Niacin', 'mg', 'vitamin_mineral', null, 280, ['406']),
  nutrient(
    'pantothenic_acid',
    'Pantothenic Acid',
    'mg',
    'vitamin_mineral',
    null,
    290,
    ['410'],
  ),
  nutrient('vitamin_b6', 'Vitamin B6', 'mg', 'vitamin_mineral', null, 300, [
    '415',
  ]),
  nutrient('folate_dfe', 'Folate (DFE)', 'mcg', 'vitamin_mineral', null, 310, [
    '435',
  ]),
  nutrient('food_folate', 'Food Folate', 'mcg', 'detailed', 'folate_dfe', 311, [
    '432',
  ]),
  nutrient('folic_acid', 'Folic Acid', 'mcg', 'detailed', 'folate_dfe', 312, [
    '431',
  ]),
  nutrient('vitamin_b12', 'Vitamin B12', 'mcg', 'vitamin_mineral', null, 320, [
    '418',
  ]),
  nutrient('choline', 'Choline', 'mg', 'vitamin_mineral', null, 330, ['421']),
  nutrient('calcium', 'Calcium', 'mg', 'vitamin_mineral', null, 400, ['301']),
  nutrient('iron', 'Iron', 'mg', 'vitamin_mineral', null, 410, ['303']),
  nutrient('magnesium', 'Magnesium', 'mg', 'vitamin_mineral', null, 420, [
    '304',
  ]),
  nutrient('phosphorus', 'Phosphorus', 'mg', 'vitamin_mineral', null, 430, [
    '305',
  ]),
  nutrient('potassium', 'Potassium', 'mg', 'vitamin_mineral', null, 440, [
    '306',
  ]),
  nutrient('zinc', 'Zinc', 'mg', 'vitamin_mineral', null, 450, ['309']),
  nutrient('copper', 'Copper', 'mg', 'vitamin_mineral', null, 460, ['312']),
  nutrient('manganese', 'Manganese', 'mg', 'vitamin_mineral', null, 470, [
    '315',
  ]),
  nutrient('selenium', 'Selenium', 'mcg', 'vitamin_mineral', null, 480, [
    '317',
  ]),
  nutrient('fluoride', 'Fluoride', 'mcg', 'vitamin_mineral', null, 490, [
    '313',
  ]),
  nutrient('iodine', 'Iodine', 'mcg', 'vitamin_mineral', null, 500, ['314']),

  nutrient('energy_kj', 'Energy', 'kJ', 'detailed', null, 1000, ['268']),
  nutrient('water', 'Water', 'g', 'detailed', null, 1010, ['255']),
  nutrient('ash', 'Ash', 'g', 'detailed', null, 1020, ['207']),
  nutrient('alcohol', 'Alcohol', 'g', 'detailed', null, 1030, ['221']),
  nutrient('caffeine', 'Caffeine', 'mg', 'detailed', null, 1040, ['262']),
  nutrient('theobromine', 'Theobromine', 'mg', 'detailed', null, 1050, ['263']),
  nutrient('starch', 'Starch', 'g', 'detailed', 'total_carbohydrates', 1100, [
    '209',
  ]),
  nutrient('sucrose', 'Sucrose', 'g', 'detailed', 'total_sugars', 1110, [
    '210',
  ]),
  nutrient('glucose', 'Glucose', 'g', 'detailed', 'total_sugars', 1120, [
    '211',
  ]),
  nutrient('fructose', 'Fructose', 'g', 'detailed', 'total_sugars', 1130, [
    '212',
  ]),
  nutrient('lactose', 'Lactose', 'g', 'detailed', 'total_sugars', 1140, [
    '213',
  ]),
  nutrient('maltose', 'Maltose', 'g', 'detailed', 'total_sugars', 1150, [
    '214',
  ]),
  nutrient('galactose', 'Galactose', 'g', 'detailed', 'total_sugars', 1160, [
    '287',
  ]),
  nutrient('ala', 'ALA', 'g', 'detailed', 'polyunsaturated_fat', 1200, ['851']),
  nutrient('epa', 'EPA', 'g', 'detailed', 'polyunsaturated_fat', 1210, ['629']),
  nutrient('dha', 'DHA', 'g', 'detailed', 'polyunsaturated_fat', 1220, ['621']),
  nutrient('dpa', 'DPA', 'g', 'detailed', 'polyunsaturated_fat', 1230, ['631']),
  nutrient('vitamin_a_iu', 'Vitamin A (IU)', 'IU', 'detailed', null, 1300, [
    '318',
  ]),
  nutrient('vitamin_d_iu', 'Vitamin D (IU)', 'IU', 'detailed', null, 1310, [
    '324',
  ]),
  nutrient('folate_total', 'Folate, total', 'mcg', 'detailed', null, 1320, [
    '417',
  ]),
  nutrient(
    'vitamin_k_dihydro',
    'Vitamin K (Dihydrophylloquinone)',
    'mcg',
    'detailed',
    'vitamin_k',
    1330,
    ['429'],
  ),
  nutrient(
    'lutein_zeaxanthin',
    'Lutein + zeaxanthin',
    'mcg',
    'detailed',
    null,
    1340,
    ['338'],
  ),
  nutrient('lycopene', 'Lycopene', 'mcg', 'detailed', null, 1350, ['337']),
  nutrient('tryptophan', 'Tryptophan', 'g', 'detailed', 'protein', 1400, [
    '501',
  ]),
  nutrient('threonine', 'Threonine', 'g', 'detailed', 'protein', 1410, ['502']),
  nutrient('isoleucine', 'Isoleucine', 'g', 'detailed', 'protein', 1420, [
    '503',
  ]),
  nutrient('leucine', 'Leucine', 'g', 'detailed', 'protein', 1430, ['504']),
  nutrient('lysine', 'Lysine', 'g', 'detailed', 'protein', 1440, ['505']),
  nutrient('methionine', 'Methionine', 'g', 'detailed', 'protein', 1450, [
    '506',
  ]),
  nutrient('cystine', 'Cystine', 'g', 'detailed', 'protein', 1460, ['507']),
  nutrient('phenylalanine', 'Phenylalanine', 'g', 'detailed', 'protein', 1470, [
    '508',
  ]),
  nutrient('tyrosine', 'Tyrosine', 'g', 'detailed', 'protein', 1480, ['509']),
  nutrient('valine', 'Valine', 'g', 'detailed', 'protein', 1490, ['510']),
  nutrient('arginine', 'Arginine', 'g', 'detailed', 'protein', 1500, ['511']),
  nutrient('histidine', 'Histidine', 'g', 'detailed', 'protein', 1510, ['512']),
  nutrient('alanine', 'Alanine', 'g', 'detailed', 'protein', 1520, ['513']),
  nutrient('aspartic_acid', 'Aspartic Acid', 'g', 'detailed', 'protein', 1530, [
    '514',
  ]),
  nutrient('glutamic_acid', 'Glutamic Acid', 'g', 'detailed', 'protein', 1540, [
    '515',
  ]),
  nutrient('glycine', 'Glycine', 'g', 'detailed', 'protein', 1550, ['516']),
  nutrient('proline', 'Proline', 'g', 'detailed', 'protein', 1560, ['517']),
  nutrient('serine', 'Serine', 'g', 'detailed', 'protein', 1570, ['518']),
  nutrient(
    'hydroxyproline',
    'Hydroxyproline',
    'g',
    'detailed',
    'protein',
    1580,
    ['521'],
  ),
  nutrient('cysteine', 'Cysteine', 'g', 'detailed', 'protein', 1590, ['526']),
];

const BY_CODE = new Map(
  CANONICAL_NUTRIENTS.map((nutrient) => [nutrient.code, nutrient]),
);

const BY_USDA_NBR = new Map<string, CanonicalNutrient>();
for (const nutrient of CANONICAL_NUTRIENTS) {
  for (const nbr of nutrient.usdaNbrs) {
    if (BY_USDA_NBR.has(nbr)) {
      throw new Error(
        `USDA nutrient ${nbr} is mapped to more than one canonical nutrient.`,
      );
    }
    BY_USDA_NBR.set(nbr, nutrient);
  }
}

export function canonicalNutrients(): readonly CanonicalNutrient[] {
  return CANONICAL_NUTRIENTS;
}

export function canonicalNutrientByCode(
  code: string,
): CanonicalNutrient | undefined {
  return BY_CODE.get(code);
}

export function canonicalNutrientByUsdaNbr(
  usdaNbr: string,
): CanonicalNutrient | undefined {
  return BY_USDA_NBR.get(usdaNbr);
}

export function isCalorieUsdaNbr(usdaNbr: string): boolean {
  return (CALORIE_USDA_NBRS as readonly string[]).includes(usdaNbr);
}

export function caloriePreference(usdaNbr: string): number {
  const index = (CALORIE_USDA_NBRS as readonly string[]).indexOf(usdaNbr);
  return index === -1 ? Number.POSITIVE_INFINITY : index;
}

/**
 * Normalize a USDA (or catalog) unit to Vita's standard spelling.
 * Unknown units are lowercased when they were all-caps letters.
 */
export function normalizeNutrientUnit(unit: string): string {
  const trimmed = unit.trim();
  const key = trimmed.toUpperCase().replaceAll('µ', 'U').replaceAll('Μ', 'U');
  switch (key) {
    case 'KCAL':
      return 'kcal';
    case 'KJ':
      return 'kJ';
    case 'G':
      return 'g';
    case 'MG':
      return 'mg';
    case 'UG':
    case 'MCG':
      return 'mcg';
    case 'IU':
      return 'IU';
    case 'MCG_RE':
      return 'mcg';
    case 'MG_ATE':
      return 'mg';
    case 'PH':
      return 'pH';
    case 'SP_GR':
      return 'sp_gr';
    case 'UMOL_TE':
      return 'umol_te';
    case 'MG_GAE':
      return 'mg_gae';
    default:
      if (/^[A-Z]+$/.test(trimmed)) {
        return trimmed.toLowerCase();
      }
      return trimmed;
  }
}

export function unmappedNutrientOrder(
  rank: string | null,
  usdaNbr: string,
): number {
  if (rank !== null && /^[0-9]+(\.[0-9]+)?$/.test(rank)) {
    const parsed = Number(rank);
    if (Number.isFinite(parsed) && parsed < 999999) {
      return 20000 + Math.round(parsed);
    }
  }
  const numeric = Number(usdaNbr);
  if (Number.isFinite(numeric)) {
    return 80000 + Math.round(numeric * 10);
  }
  return 100000;
}

function nutrient(
  code: string,
  name: string,
  unit: string,
  displayTier: NutrientDisplayTier,
  parentCode: string | null,
  displayOrder: number,
  usdaNbrs: readonly string[],
): CanonicalNutrient {
  return {
    code,
    name,
    unit,
    displayTier,
    parentCode,
    displayOrder,
    usdaNbrs,
  };
}
