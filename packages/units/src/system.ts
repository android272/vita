import { InvalidUnitSystemError } from './errors.js';
import { isUnitSystem, type UnitSystem } from './units.js';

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
