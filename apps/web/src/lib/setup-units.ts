import type { UnitDimensionDefaults, UnitSystem } from '@vita/core';
import { guessUnitSystemDefaults } from '@vita/units';
import {
  UNIT_DIMENSIONS,
  dimensionLabel,
  systemLabel,
  type UnitDimension,
} from './unit-settings';

export function browserLocale(): string | undefined {
  if (typeof navigator === 'undefined') {
    return undefined;
  }
  const language = navigator.language;
  if (typeof language !== 'string') {
    return undefined;
  }
  const trimmed = language.trim();
  return trimmed === '' ? undefined : trimmed;
}

/** Volume, weight, and length guessed from a browser locale or region. */
export function guessedSetupUnitDefaults(
  locale: string | undefined,
): UnitDimensionDefaults {
  return guessUnitSystemDefaults(locale);
}

export function regionGuessNote(locale: string | undefined): string {
  if (locale === undefined) {
    return 'No region was detected, so Metric is selected for volume, weight, and length.';
  }
  return `These defaults were guessed from your region (${locale}).`;
}

export function withSetupPreset(system: UnitSystem): UnitDimensionDefaults {
  return { volume: system, weight: system, length: system };
}

export function withSetupDimension(
  current: UnitDimensionDefaults,
  dimension: UnitDimension,
  system: UnitSystem,
): UnitDimensionDefaults {
  return { ...current, [dimension]: system };
}

export function sharedSetupDefault(
  defaults: UnitDimensionDefaults,
): UnitSystem | null {
  if (
    defaults.volume === defaults.weight &&
    defaults.weight === defaults.length
  ) {
    return defaults.volume;
  }
  return null;
}

export function setupPresetLabel(
  system: UnitSystem,
  selected: boolean,
): string {
  const name =
    system === 'IMPERIAL' ? 'Set all to Imperial' : 'Set all to Metric';
  return selected ? `${name}, selected` : name;
}

export function setupUnitPayload(defaults: UnitDimensionDefaults): {
  unitDefaults: UnitDimensionDefaults;
} {
  return {
    unitDefaults: {
      volume: defaults.volume,
      weight: defaults.weight,
      length: defaults.length,
    },
  };
}

export function savedUnitSummary(defaults: UnitDimensionDefaults): string {
  return UNIT_DIMENSIONS.map(
    (dimension) =>
      `${dimensionLabel(dimension)} ${systemLabel(defaults[dimension])}`,
  ).join(', ');
}
