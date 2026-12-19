import { InvalidUnitSystemError } from './errors.js';
import { isUnitSystem, type Dimension, type UnitSystem } from './units.js';

/**
 * Regions whose everyday cooking units are US customary.
 * Every other region, including a missing one, uses metric.
 */
export const IMPERIAL_REGIONS = ['US', 'LR', 'MM'] as const;

export type ImperialRegion = (typeof IMPERIAL_REGIONS)[number];

/**
 * Values a caller already has. `null` and `undefined` mean that level is unset.
 * Resolution order is recipe, then module, then the instance default.
 */
export interface UnitSystemResolution {
  readonly recipeOverride?: UnitSystem | null;
  readonly moduleOverride?: UnitSystem | null;
  readonly instanceDefault: UnitSystem;
}

const IMPERIAL_REGION_SET = new Set<string>(IMPERIAL_REGIONS);

/**
 * Guess a unit system from a BCP 47 locale (`en-US`, `my-MM`) or a region
 * code (`US`, `LR`, `MM`). US, Liberia, and Myanmar are imperial. Any other
 * region, and a missing or unparseable value, is metric.
 */
export function guessUnitSystem(
  localeOrRegion: string | null | undefined,
): UnitSystem {
  const region = regionFromLocale(localeOrRegion);
  if (region !== null && IMPERIAL_REGION_SET.has(region)) {
    return 'IMPERIAL';
  }
  return 'METRIC';
}

/**
 * Pick the unit system to display.
 * A set recipe override wins, then a set module override, then the instance
 * default. `null` and `undefined` are unset and fall through. A value that is
 * present but not `IMPERIAL` or `METRIC` throws, including an override that
 * a higher level would have shadowed, so bad stored data is not skipped.
 */
export function resolveUnitSystem(sources: UnitSystemResolution): UnitSystem {
  const recipe = readOptionalSystem(sources.recipeOverride);
  const moduleSystem = readOptionalSystem(sources.moduleOverride);
  const instanceDefault = readRequiredSystem(sources.instanceDefault);
  return recipe ?? moduleSystem ?? instanceDefault;
}

/**
 * Dimensions that have their own imperial or metric default.
 * Mass is configured as `weight`. Counts have no system.
 */
export const UNIT_SETTING_DIMENSIONS = ['volume', 'weight', 'length'] as const;

export type UnitSettingDimension = (typeof UNIT_SETTING_DIMENSIONS)[number];

export interface UnitDimensionDefaults {
  readonly volume: UnitSystem;
  readonly weight: UnitSystem;
  readonly length: UnitSystem;
}

/**
 * One level of a dimension-aware override.
 * A bare `IMPERIAL` or `METRIC` applies to every dimension.
 * An object sets only the dimensions it names. `null` and `undefined` on a
 * dimension, and a null level, are unset.
 */
export type UnitSystemLevel =
  | UnitSystem
  | {
      readonly volume?: UnitSystem | null;
      readonly weight?: UnitSystem | null;
      readonly length?: UnitSystem | null;
    }
  | null;

/**
 * Values a caller already has for volume, weight, and length.
 * Resolution order for each dimension is recipe or item, then module, then
 * the instance default for that dimension.
 */
export interface UnitDimensionResolution {
  readonly recipeOverride?: UnitSystemLevel;
  readonly moduleOverride?: UnitSystemLevel;
  readonly instanceDefault: UnitSystem | UnitDimensionDefaults;
}

const SETTING_DIMENSION_SET = new Set<string>(UNIT_SETTING_DIMENSIONS);

/**
 * Guess volume, weight, and length together.
 * US, Liberia, and Myanmar are imperial for all three. Every other region,
 * and a missing or unparseable value, is metric for all three.
 */
export function guessUnitSystemDefaults(
  localeOrRegion: string | null | undefined,
): UnitDimensionDefaults {
  const system = guessUnitSystem(localeOrRegion);
  return { volume: system, weight: system, length: system };
}

/**
 * Setting dimension for a unit dimension.
 * Mass is stored as weight. Counts are not displayed in a unit system.
 */
export function settingDimensionFor(
  dimension: Dimension,
): UnitSettingDimension | null {
  if (dimension === 'volume') {
    return 'volume';
  }
  if (dimension === 'mass') {
    return 'weight';
  }
  if (dimension === 'length') {
    return 'length';
  }
  if (dimension === 'count') {
    return null;
  }
  throw new Error(
    `Unknown unit dimension "${String(dimension)}". Expected volume, mass, count, or length.`,
  );
}

export function isUnitSettingDimension(
  value: string,
): value is UnitSettingDimension {
  return SETTING_DIMENSION_SET.has(value);
}

/**
 * Pick the unit system for one dimension.
 * A set recipe or item override wins, then a set module override, then the
 * instance default for that dimension. A bare system at any level applies to
 * every dimension. `null` and `undefined` fall through. A value that is
 * present but not `IMPERIAL` or `METRIC` throws, including a field on another
 * dimension and an override a higher level would have shadowed.
 */
export function resolveUnitSystemForDimension(
  dimension: UnitSettingDimension,
  sources: UnitDimensionResolution,
): UnitSystem {
  assertSettingDimension(dimension);
  const recipe = readLevel(sources.recipeOverride, dimension);
  const moduleSystem = readLevel(sources.moduleOverride, dimension);
  const instanceDefault = readInstanceDefault(
    sources.instanceDefault,
    dimension,
  );
  return recipe ?? moduleSystem ?? instanceDefault;
}

/** Resolve volume, weight, and length. Each dimension follows the same order. */
export function resolveUnitSystems(
  sources: UnitDimensionResolution,
): UnitDimensionDefaults {
  return {
    volume: resolveUnitSystemForDimension('volume', sources),
    weight: resolveUnitSystemForDimension('weight', sources),
    length: resolveUnitSystemForDimension('length', sources),
  };
}

export function regionFromLocale(
  localeOrRegion: string | null | undefined,
): string | null {
  if (typeof localeOrRegion !== 'string') {
    return null;
  }
  const trimmed = localeOrRegion.trim().replaceAll('_', '-');
  if (trimmed === '') {
    return null;
  }
  try {
    const region = new Intl.Locale(trimmed).region;
    if (region !== undefined && region !== '') {
      return region.toUpperCase();
    }
  } catch {
    return null;
  }
  // `Intl.Locale` treats a bare region such as "US" as a language with no
  // region. Use it as a region only when it is one. "en" stays unset.
  if (/^[A-Za-z]{2}$/u.test(trimmed) && isRegionCode(trimmed)) {
    return trimmed.toUpperCase();
  }
  return null;
}

let regionDisplayNames: Intl.DisplayNames | undefined;

function isRegionCode(code: string): boolean {
  const upper = code.toUpperCase();
  try {
    const name = regionNames().of(upper);
    return typeof name === 'string' && name.toUpperCase() !== upper;
  } catch {
    return false;
  }
}

function regionNames(): Intl.DisplayNames {
  regionDisplayNames ??= new Intl.DisplayNames('en', { type: 'region' });
  return regionDisplayNames;
}

function assertSettingDimension(
  value: string,
): asserts value is UnitSettingDimension {
  if (!isUnitSettingDimension(value)) {
    throw new Error(
      `Unknown unit dimension "${value}". Expected volume, weight, or length.`,
    );
  }
}

function readLevel(
  level: UnitSystemLevel | undefined,
  dimension: UnitSettingDimension,
): UnitSystem | undefined {
  if (level === undefined || level === null) {
    return undefined;
  }
  if (typeof level === 'string') {
    return readRequiredSystem(level);
  }
  if (typeof level !== 'object' || Array.isArray(level)) {
    throw new InvalidUnitSystemError(systemLabel(level));
  }
  assertOnlySettingKeys(level);
  let selected: UnitSystem | undefined;
  for (const key of UNIT_SETTING_DIMENSIONS) {
    if (!Object.hasOwn(level, key)) {
      continue;
    }
    const value = level[key];
    if (value === undefined || value === null) {
      continue;
    }
    const system = readRequiredSystem(value);
    if (key === dimension) {
      selected = system;
    }
  }
  return selected;
}

function readInstanceDefault(
  value: UnitSystem | UnitDimensionDefaults,
  dimension: UnitSettingDimension,
): UnitSystem {
  if (typeof value === 'string' || value === null || value === undefined) {
    return readRequiredSystem(value);
  }
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new InvalidUnitSystemError(systemLabel(value));
  }
  assertOnlySettingKeys(value);
  const defaults: UnitDimensionDefaults = {
    volume: readRequiredSystem(value.volume),
    weight: readRequiredSystem(value.weight),
    length: readRequiredSystem(value.length),
  };
  return defaults[dimension];
}

function assertOnlySettingKeys(value: object): void {
  for (const key of Object.keys(value)) {
    if (!isUnitSettingDimension(key)) {
      throw new Error(
        `Unknown unit dimension "${key}". Expected volume, weight, or length.`,
      );
    }
  }
}

function readOptionalSystem(value: unknown): UnitSystem | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  return readRequiredSystem(value);
}

function readRequiredSystem(value: unknown): UnitSystem {
  if (typeof value === 'string' && isUnitSystem(value)) {
    return value;
  }
  throw new InvalidUnitSystemError(systemLabel(value));
}

function systemLabel(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  if (value === null) {
    return 'null';
  }
  if (value === undefined) {
    return 'undefined';
  }
  return typeof value;
}
