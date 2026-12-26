import { formatAmount } from '@vita/units';

export const NUTRITION_DISPLAY_TIERS = [
  'core',
  'vitamin_mineral',
  'detailed',
] as const;

export type NutritionDisplayTier = (typeof NUTRITION_DISPLAY_TIERS)[number];

export interface NutritionFactsNutrient {
  code: string;
  name: string;
  unit: string;
  displayTier: NutritionDisplayTier;
  parentCode: string | null;
  displayOrder: number;
  amount: number | null;
  secondaryAmount?: number | null;
  partial?: boolean;
}

export interface NutritionFactsRow {
  code: string;
  name: string;
  unit: string;
  amount: number | null;
  secondaryAmount: number | null;
  depth: number;
  partial: boolean;
  children: NutritionFactsRow[];
}

export interface NutritionFactsModel {
  core: NutritionFactsRow[];
  vitamins: NutritionFactsRow[];
  detailed: NutritionFactsRow[];
  detailedZeroCount: number;
}

const CARBOHYDRATE_CODES = new Set(['total_carbohydrates', 'chocdf', '205']);
const FIBER_CODES = new Set(['dietary_fiber', 'fibtg', '291']);
const NET_CARBS_CODE = 'net_carbs';
const NET_CARBS_ORDER = 54;
const CATALOG_DEFAULT_ORDER = 100000;

interface KnownDisplay {
  displayTier: NutritionDisplayTier;
  parentCode: string | null;
  displayOrder: number;
}

/**
 * Canonical display metadata used when a catalog row still has the schema
 * default (`detailed`, order 100000). Imported USDA rows already carry the
 * taxonomy values from the API.
 */
const KNOWN_DISPLAY: ReadonlyMap<string, KnownDisplay> = new Map([
  ['calories', { displayTier: 'core', parentCode: null, displayOrder: 10 }],
  ['enerc_kcal', { displayTier: 'core', parentCode: null, displayOrder: 10 }],
  ['208', { displayTier: 'core', parentCode: null, displayOrder: 10 }],
  ['total_fat', { displayTier: 'core', parentCode: null, displayOrder: 20 }],
  ['fat', { displayTier: 'core', parentCode: null, displayOrder: 20 }],
  [
    'saturated_fat',
    { displayTier: 'core', parentCode: 'total_fat', displayOrder: 21 },
  ],
  [
    'trans_fat',
    { displayTier: 'core', parentCode: 'total_fat', displayOrder: 22 },
  ],
  ['cholesterol', { displayTier: 'core', parentCode: null, displayOrder: 30 }],
  ['sodium', { displayTier: 'core', parentCode: null, displayOrder: 40 }],
  [
    'total_carbohydrates',
    { displayTier: 'core', parentCode: null, displayOrder: 50 },
  ],
  [
    'dietary_fiber',
    {
      displayTier: 'core',
      parentCode: 'total_carbohydrates',
      displayOrder: 51,
    },
  ],
  [
    'total_sugars',
    {
      displayTier: 'core',
      parentCode: 'total_carbohydrates',
      displayOrder: 52,
    },
  ],
  [
    'added_sugars',
    { displayTier: 'core', parentCode: 'total_sugars', displayOrder: 53 },
  ],
  ['protein', { displayTier: 'core', parentCode: null, displayOrder: 60 }],
  [
    'vitamin_a_rae',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 200 },
  ],
  [
    'retinol',
    { displayTier: 'detailed', parentCode: 'vitamin_a_rae', displayOrder: 201 },
  ],
  [
    'beta_carotene',
    { displayTier: 'detailed', parentCode: 'vitamin_a_rae', displayOrder: 202 },
  ],
  [
    'alpha_carotene',
    { displayTier: 'detailed', parentCode: 'vitamin_a_rae', displayOrder: 203 },
  ],
  [
    'beta_cryptoxanthin',
    { displayTier: 'detailed', parentCode: 'vitamin_a_rae', displayOrder: 204 },
  ],
  [
    'vitamin_c',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 220 },
  ],
  [
    'vitamin_d',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 230 },
  ],
  [
    'vitamin_d2',
    { displayTier: 'detailed', parentCode: 'vitamin_d', displayOrder: 231 },
  ],
  [
    'vitamin_d3',
    { displayTier: 'detailed', parentCode: 'vitamin_d', displayOrder: 232 },
  ],
  [
    'vitamin_e',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 240 },
  ],
  [
    'vitamin_k',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 250 },
  ],
  [
    'vitamin_k1',
    { displayTier: 'detailed', parentCode: 'vitamin_k', displayOrder: 251 },
  ],
  [
    'vitamin_k2',
    { displayTier: 'detailed', parentCode: 'vitamin_k', displayOrder: 252 },
  ],
  [
    'thiamin',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 260 },
  ],
  [
    'riboflavin',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 270 },
  ],
  [
    'niacin',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 280 },
  ],
  [
    'pantothenic_acid',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 290 },
  ],
  [
    'vitamin_b6',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 300 },
  ],
  [
    'folate_dfe',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 310 },
  ],
  [
    'food_folate',
    { displayTier: 'detailed', parentCode: 'folate_dfe', displayOrder: 311 },
  ],
  [
    'folic_acid',
    { displayTier: 'detailed', parentCode: 'folate_dfe', displayOrder: 312 },
  ],
  [
    'vitamin_b12',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 320 },
  ],
  [
    'choline',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 330 },
  ],
  [
    'calcium',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 400 },
  ],
  [
    'iron',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 410 },
  ],
  [
    'magnesium',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 420 },
  ],
  [
    'phosphorus',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 430 },
  ],
  [
    'potassium',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 440 },
  ],
  [
    'zinc',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 450 },
  ],
  [
    'copper',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 460 },
  ],
  [
    'manganese',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 470 },
  ],
  [
    'selenium',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 480 },
  ],
  [
    'fluoride',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 490 },
  ],
  [
    'iodine',
    { displayTier: 'vitamin_mineral', parentCode: null, displayOrder: 500 },
  ],
]);

export function isNutritionDisplayTier(
  value: string,
): value is NutritionDisplayTier {
  return (NUTRITION_DISPLAY_TIERS as readonly string[]).includes(value);
}

export function readNutritionDisplayTier(
  value: string | undefined,
): NutritionDisplayTier {
  if (value !== undefined && isNutritionDisplayTier(value)) {
    return value;
  }
  return 'detailed';
}

/** Normalize catalog units to the Nutrition Facts spellings. */
export function normalizeNutritionUnit(unit: string): string {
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
    default:
      if (/^[A-Z]+$/.test(trimmed)) {
        return trimmed.toLowerCase();
      }
      return trimmed;
  }
}

export function formatNutritionAmount(amount: number | null): string {
  if (amount === null || !Number.isFinite(amount)) {
    return 'unavailable';
  }
  return formatAmount(amount, 2);
}

export function formatNutritionValue(
  amount: number | null,
  unit: string,
): string {
  const formatted = formatNutritionAmount(amount);
  if (formatted === 'unavailable') {
    return formatted;
  }
  return `${formatted} ${normalizeNutritionUnit(unit)}`;
}

/**
 * Net carbs are available carbohydrate: total carbs minus fiber, never below
 * zero. Missing fiber counts as 0. The row is omitted when total
 * carbohydrates are absent.
 */
export function netCarbsAmount(
  carbohydrates: number | null,
  fiber: number | null,
): number | null {
  if (carbohydrates === null || !Number.isFinite(carbohydrates)) {
    return null;
  }
  const fiberAmount =
    fiber === null || !Number.isFinite(fiber) ? 0 : Math.max(0, fiber);
  return Math.max(0, carbohydrates - fiberAmount);
}

export function buildNutritionFacts(
  nutrients: readonly NutritionFactsNutrient[],
  options: { includeDetailedZeros?: boolean } = {},
): NutritionFactsModel {
  const prepared = nutrients.map(normalizeNutrient);
  const byCode = indexByCode(prepared);
  const coreNutrients = withNetCarbs(
    prepared.filter((item) => item.displayTier === 'core'),
    byCode,
  );
  const vitaminCodes = vitaminMineralCodes(prepared, byCode);
  const vitaminNutrients = prepared.filter((item) =>
    vitaminCodes.has(codeKey(item.code)),
  );
  const detailedNutrients = prepared.filter(
    (item) =>
      item.displayTier === 'detailed' && !vitaminCodes.has(codeKey(item.code)),
  );
  const visibleDetailed =
    options.includeDetailedZeros === true
      ? detailedNutrients
      : detailedNutrients.filter((item) => !isZeroNutrient(item));

  return {
    core: buildForest(coreNutrients),
    vitamins: buildForest(vitaminNutrients),
    detailed: buildForest(visibleDetailed),
    detailedZeroCount: detailedNutrients.filter((item) => isZeroNutrient(item))
      .length,
  };
}

export function flattenNutritionRows(
  rows: readonly NutritionFactsRow[],
): NutritionFactsRow[] {
  const flat: NutritionFactsRow[] = [];
  for (const row of rows) {
    flat.push(row);
    flat.push(...flattenNutritionRows(row.children));
  }
  return flat;
}

function normalizeNutrient(
  nutrient: NutritionFactsNutrient,
): NutritionFactsNutrient {
  const known = KNOWN_DISPLAY.get(codeKey(nutrient.code));
  const catalogDefault =
    nutrient.displayTier === 'detailed' &&
    nutrient.displayOrder >= CATALOG_DEFAULT_ORDER;
  const displayTier =
    catalogDefault && known !== undefined
      ? known.displayTier
      : nutrient.displayTier;
  const displayOrder =
    catalogDefault && known !== undefined
      ? known.displayOrder
      : nutrient.displayOrder;
  const parentCode =
    nutrient.parentCode === null || nutrient.parentCode.trim() === ''
      ? (known?.parentCode ?? null)
      : nutrient.parentCode;
  return {
    ...nutrient,
    unit: normalizeNutritionUnit(nutrient.unit),
    displayTier,
    displayOrder,
    parentCode,
  };
}

function indexByCode(
  nutrients: readonly NutritionFactsNutrient[],
): Map<string, NutritionFactsNutrient> {
  const index = new Map<string, NutritionFactsNutrient>();
  for (const nutrient of nutrients) {
    index.set(codeKey(nutrient.code), nutrient);
  }
  return index;
}

function withNetCarbs(
  core: readonly NutritionFactsNutrient[],
  byCode: ReadonlyMap<string, NutritionFactsNutrient>,
): NutritionFactsNutrient[] {
  const carbohydrates = findByCodes(byCode, CARBOHYDRATE_CODES);
  if (carbohydrates === undefined) {
    return [...core];
  }
  const fiber = findByCodes(byCode, FIBER_CODES);
  const amount = netCarbsAmount(carbohydrates.amount, fiber?.amount ?? null);
  const secondaryAmount =
    carbohydrates.secondaryAmount === undefined
      ? undefined
      : netCarbsAmount(
          carbohydrates.secondaryAmount,
          fiber?.secondaryAmount ?? null,
        );
  if (
    amount === null &&
    (secondaryAmount === undefined || secondaryAmount === null)
  ) {
    return [...core];
  }
  return [
    ...core,
    {
      code: NET_CARBS_CODE,
      name: 'Net Carbs',
      unit: 'g',
      displayTier: 'core',
      parentCode: carbohydrates.code,
      displayOrder: NET_CARBS_ORDER,
      amount,
      secondaryAmount,
      partial: carbohydrates.partial === true || fiber?.partial === true,
    },
  ];
}

function findByCodes(
  byCode: ReadonlyMap<string, NutritionFactsNutrient>,
  codes: ReadonlySet<string>,
): NutritionFactsNutrient | undefined {
  for (const code of codes) {
    const match = byCode.get(code);
    if (match !== undefined) {
      return match;
    }
  }
  return undefined;
}

function vitaminMineralCodes(
  nutrients: readonly NutritionFactsNutrient[],
  byCode: ReadonlyMap<string, NutritionFactsNutrient>,
): Set<string> {
  const codes = new Set<string>();
  for (const nutrient of nutrients) {
    if (
      nutrient.displayTier === 'vitamin_mineral' ||
      hasVitaminMineralAncestor(nutrient, byCode)
    ) {
      codes.add(codeKey(nutrient.code));
    }
  }
  return codes;
}

function hasVitaminMineralAncestor(
  nutrient: NutritionFactsNutrient,
  byCode: ReadonlyMap<string, NutritionFactsNutrient>,
): boolean {
  const seen = new Set<string>([codeKey(nutrient.code)]);
  let parentCode = nutrient.parentCode;
  while (parentCode !== null) {
    const key = codeKey(parentCode);
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    const parent = byCode.get(key);
    if (parent === undefined) {
      return false;
    }
    if (parent.displayTier === 'vitamin_mineral') {
      return true;
    }
    parentCode = parent.parentCode;
  }
  return false;
}

function buildForest(
  nutrients: readonly NutritionFactsNutrient[],
): NutritionFactsRow[] {
  const sorted = [...nutrients].sort(compareNutrients);
  const present = new Set(sorted.map((item) => codeKey(item.code)));
  const children = new Map<string, NutritionFactsNutrient[]>();
  const roots: NutritionFactsNutrient[] = [];
  for (const nutrient of sorted) {
    const parentKey =
      nutrient.parentCode === null ? null : codeKey(nutrient.parentCode);
    if (parentKey !== null && present.has(parentKey)) {
      const list = children.get(parentKey) ?? [];
      list.push(nutrient);
      children.set(parentKey, list);
      continue;
    }
    roots.push(nutrient);
  }
  return roots.map((nutrient) => toRow(nutrient, children, 0));
}

function toRow(
  nutrient: NutritionFactsNutrient,
  children: ReadonlyMap<string, NutritionFactsNutrient[]>,
  depth: number,
): NutritionFactsRow {
  const nested = children.get(codeKey(nutrient.code)) ?? [];
  return {
    code: nutrient.code,
    name: nutrient.name,
    unit: nutrient.unit,
    amount: nutrient.amount,
    secondaryAmount:
      nutrient.secondaryAmount === undefined ? null : nutrient.secondaryAmount,
    depth,
    partial: nutrient.partial === true,
    children: nested.map((child) => toRow(child, children, depth + 1)),
  };
}

function compareNutrients(
  left: NutritionFactsNutrient,
  right: NutritionFactsNutrient,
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

function isZeroNutrient(nutrient: NutritionFactsNutrient): boolean {
  const primaryZero = nutrient.amount === 0;
  const secondaryZero =
    nutrient.secondaryAmount === undefined ||
    nutrient.secondaryAmount === null ||
    nutrient.secondaryAmount === 0;
  return primaryZero && secondaryZero;
}

function codeKey(code: string): string {
  return code.trim().toLowerCase();
}
