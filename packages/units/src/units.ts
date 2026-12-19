import { UnknownUnitError } from './errors.js';
import { rational, type Rational } from './rational.js';

export const UNIT_SYSTEMS = ['IMPERIAL', 'METRIC'] as const;

export type UnitSystem = (typeof UNIT_SYSTEMS)[number];

export const DIMENSIONS = ['volume', 'mass', 'count', 'length'] as const;

export type Dimension = (typeof DIMENSIONS)[number];

export const VOLUME_UNIT_IDS = [
  'tsp',
  'tbsp',
  'fl oz',
  'cup',
  'pint',
  'quart',
  'gallon',
  'mL',
  'L',
] as const;

export type VolumeUnitId = (typeof VOLUME_UNIT_IDS)[number];

export const MASS_UNIT_IDS = ['mg', 'g', 'kg', 'oz', 'lb'] as const;

export type MassUnitId = (typeof MASS_UNIT_IDS)[number];

export const COUNT_UNIT_IDS = [
  'each',
  'pinch',
  'dash',
  'clove',
  'slice',
] as const;

export type CountUnitId = (typeof COUNT_UNIT_IDS)[number];

export const LENGTH_UNIT_IDS = ['mm', 'cm', 'm', 'in', 'ft'] as const;

export type LengthUnitId = (typeof LENGTH_UNIT_IDS)[number];

export const UNIT_IDS = [
  ...VOLUME_UNIT_IDS,
  ...MASS_UNIT_IDS,
  ...COUNT_UNIT_IDS,
  ...LENGTH_UNIT_IDS,
] as const;

export type UnitId = (typeof UNIT_IDS)[number];

export interface UnitDefinition {
  readonly id: UnitId;
  readonly dimension: Dimension;
  readonly system: UnitSystem | null;
  readonly singular: string;
  readonly plural: string;
  readonly symbol: string;
  readonly convertible: boolean;
  readonly aliases: readonly string[];
}

export interface UnitRecord extends UnitDefinition {
  /** Size of 1 unit in the dimension base (mL, mg, or mm). Null for counts. */
  readonly factor: Rational | null;
}

/**
 * US liquid gallon = 231 in³ and 1 inch = 0.0254 m, so
 * 1 gallon = 3785.411784 mL exactly.
 * 1 gallon = 768 teaspoons (4×2×2×8×2×3).
 */
const GALLON_IN_ML = rational(3785411784n, 1000000n);

/**
 * International avoirdupois pound is 0.45359237 kg exactly,
 * which is 453592.37 mg.
 */
const POUND_IN_MG = rational(45359237n, 100n);

/**
 * The international inch is 25.4 mm exactly (127/5).
 * One foot is 12 inches, which is 304.8 mm (1524/5).
 */
const INCH_IN_MM = rational(127n, 5n);
const FOOT_IN_MM = rational(1524n, 5n);

const UNIT_RECORDS: readonly UnitRecord[] = [
  volume('tsp', 'IMPERIAL', 'teaspoon', 'teaspoons', div(GALLON_IN_ML, 768n), [
    'teaspoon',
    'teaspoons',
  ]),
  volume(
    'tbsp',
    'IMPERIAL',
    'tablespoon',
    'tablespoons',
    div(GALLON_IN_ML, 256n),
    ['tbs', 'tbl', 'tablespoon', 'tablespoons'],
  ),
  volume(
    'fl oz',
    'IMPERIAL',
    'fluid ounce',
    'fluid ounces',
    div(GALLON_IN_ML, 128n),
    ['fl oz', 'floz', 'fluid ounce', 'fluid ounces'],
  ),
  volume('cup', 'IMPERIAL', 'cup', 'cups', div(GALLON_IN_ML, 16n), [
    'c',
    'cup',
    'cups',
  ]),
  volume('pint', 'IMPERIAL', 'pint', 'pints', div(GALLON_IN_ML, 8n), [
    'pt',
    'pint',
    'pints',
  ]),
  volume('quart', 'IMPERIAL', 'quart', 'quarts', div(GALLON_IN_ML, 4n), [
    'qt',
    'quart',
    'quarts',
  ]),
  volume('gallon', 'IMPERIAL', 'gallon', 'gallons', GALLON_IN_ML, [
    'gal',
    'gallon',
    'gallons',
  ]),
  volume('mL', 'METRIC', 'milliliter', 'milliliters', rational(1n), [
    'ml',
    'mls',
    'milliliter',
    'milliliters',
    'millilitre',
    'millilitres',
  ]),
  volume('L', 'METRIC', 'liter', 'liters', rational(1000n), [
    'l',
    'liter',
    'liters',
    'litre',
    'litres',
  ]),
  mass('mg', 'METRIC', 'milligram', 'milligrams', rational(1n), [
    'mg',
    'milligram',
    'milligrams',
  ]),
  mass('g', 'METRIC', 'gram', 'grams', rational(1000n), ['g', 'gram', 'grams']),
  mass('kg', 'METRIC', 'kilogram', 'kilograms', rational(1000000n), [
    'kg',
    'kilogram',
    'kilograms',
  ]),
  mass('oz', 'IMPERIAL', 'ounce', 'ounces', div(POUND_IN_MG, 16n), [
    'oz',
    'ounce',
    'ounces',
  ]),
  mass('lb', 'IMPERIAL', 'pound', 'pounds', POUND_IN_MG, [
    'lb',
    'lbs',
    'pound',
    'pounds',
  ]),
  length('mm', 'METRIC', 'millimeter', 'millimeters', rational(1n), [
    'mm',
    'millimeter',
    'millimeters',
    'millimetre',
    'millimetres',
  ]),
  length('cm', 'METRIC', 'centimeter', 'centimeters', rational(10n), [
    'cm',
    'centimeter',
    'centimeters',
    'centimetre',
    'centimetres',
  ]),
  length('m', 'METRIC', 'meter', 'meters', rational(1000n), [
    'm',
    'meter',
    'meters',
    'metre',
    'metres',
  ]),
  length('in', 'IMPERIAL', 'inch', 'inches', INCH_IN_MM, [
    'in',
    'inch',
    'inches',
  ]),
  length('ft', 'IMPERIAL', 'foot', 'feet', FOOT_IN_MM, ['ft', 'foot', 'feet']),
  count('each', ['ea', 'each', 'count', 'counts']),
  count('pinch', ['pinch', 'pinches']),
  count('dash', ['dash', 'dashes']),
  count('clove', ['clove', 'cloves']),
  count('slice', ['slice', 'slices']),
];

const BY_ID = new Map<UnitId, UnitRecord>();
const BY_ALIAS = new Map<string, UnitId>();

for (const record of UNIT_RECORDS) {
  if (BY_ID.has(record.id)) {
    throw new Error(`Duplicate unit id "${record.id}".`);
  }
  BY_ID.set(record.id, record);
  const names = new Set<string>([
    record.id,
    record.symbol,
    record.singular,
    record.plural,
    ...record.aliases,
  ]);
  for (const name of names) {
    registerAlias(name, record.id);
  }
}

export function isUnitSystem(value: string): value is UnitSystem {
  return (UNIT_SYSTEMS as readonly string[]).includes(value);
}

export function isUnitId(value: string): value is UnitId {
  return BY_ID.has(value as UnitId);
}

export function isVolumeUnit(value: string): value is VolumeUnitId {
  return isUnitId(value) && BY_ID.get(value)?.dimension === 'volume';
}

export function isMassUnit(value: string): value is MassUnitId {
  return isUnitId(value) && BY_ID.get(value)?.dimension === 'mass';
}

export function isCountUnit(value: string): value is CountUnitId {
  return isUnitId(value) && BY_ID.get(value)?.dimension === 'count';
}

export function isLengthUnit(value: string): value is LengthUnitId {
  return isUnitId(value) && BY_ID.get(value)?.dimension === 'length';
}

export function getUnit(id: UnitId): UnitDefinition {
  return toDefinition(requireUnit(id));
}

export function listUnits(dimension?: Dimension): readonly UnitDefinition[] {
  const records =
    dimension === undefined
      ? UNIT_RECORDS
      : UNIT_RECORDS.filter((record) => record.dimension === dimension);
  return records.map(toDefinition);
}

export function requireUnit(id: string): UnitRecord {
  const record = BY_ID.get(id as UnitId);
  if (record === undefined) {
    throw new UnknownUnitError(id);
  }
  return record;
}

export function unitIdForName(name: string): UnitId | null {
  return BY_ALIAS.get(normalizeUnitName(name)) ?? null;
}

export function normalizeUnitName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replaceAll('.', ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function volume(
  id: VolumeUnitId,
  system: UnitSystem,
  singular: string,
  plural: string,
  factor: Rational,
  aliases: readonly string[],
): UnitRecord {
  return {
    id,
    dimension: 'volume',
    system,
    singular,
    plural,
    symbol: id,
    convertible: true,
    factor,
    aliases,
  };
}

function mass(
  id: MassUnitId,
  system: UnitSystem,
  singular: string,
  plural: string,
  factor: Rational,
  aliases: readonly string[],
): UnitRecord {
  return {
    id,
    dimension: 'mass',
    system,
    singular,
    plural,
    symbol: id,
    convertible: true,
    factor,
    aliases,
  };
}

function length(
  id: LengthUnitId,
  system: UnitSystem,
  singular: string,
  plural: string,
  factor: Rational,
  aliases: readonly string[],
): UnitRecord {
  return {
    id,
    dimension: 'length',
    system,
    singular,
    plural,
    symbol: id,
    convertible: true,
    factor,
    aliases,
  };
}

function count(id: CountUnitId, aliases: readonly string[]): UnitRecord {
  return {
    id,
    dimension: 'count',
    system: null,
    singular: id === 'each' ? 'each' : (aliases[0] ?? id),
    plural: id === 'each' ? 'each' : pluralizeCount(id),
    symbol: id,
    convertible: false,
    factor: null,
    aliases,
  };
}

function pluralizeCount(id: CountUnitId): string {
  if (id === 'each') {
    return 'each';
  }
  if (id === 'dash') {
    return 'dashes';
  }
  return `${id}s`;
}

function div(value: Rational, denominator: bigint): Rational {
  return rational(value.n, value.d * denominator);
}

function registerAlias(name: string, id: UnitId): void {
  const key = normalizeUnitName(name);
  if (key.length === 0) {
    throw new Error(`Unit "${id}" has an empty alias.`);
  }
  const existing = BY_ALIAS.get(key);
  if (existing !== undefined && existing !== id) {
    throw new Error(`Alias "${key}" is used by both ${existing} and ${id}.`);
  }
  BY_ALIAS.set(key, id);
}

function toDefinition(record: UnitRecord): UnitDefinition {
  return {
    id: record.id,
    dimension: record.dimension,
    system: record.system,
    singular: record.singular,
    plural: record.plural,
    symbol: record.symbol,
    convertible: record.convertible,
    aliases: record.aliases,
  };
}
