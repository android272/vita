import type {
  UnitDimensionDefaults,
  UnitSystem,
  UnitSystemLevel,
} from '@vita/units';

export interface DimensionUnitUpdate {
  readonly unitSystem?: UnitSystem;
  readonly volumeUnitSystem?: UnitSystem;
  readonly weightUnitSystem?: UnitSystem;
  readonly lengthUnitSystem?: UnitSystem;
}

export interface DimensionOverrideUpdate {
  readonly unitSystem?: UnitSystem | null;
  readonly volumeUnitSystem?: UnitSystem | null;
  readonly weightUnitSystem?: UnitSystem | null;
  readonly lengthUnitSystem?: UnitSystem | null;
}

export interface DimensionOverrides {
  readonly volume: UnitSystem | null;
  readonly weight: UnitSystem | null;
  readonly length: UnitSystem | null;
}

/**
 * Legacy `unitSystem` value.
 * It is volume's system. When weight and length match volume, that one
 * system describes the household. When they differ, callers that only know
 * one system still receive a valid value, and the dimension keys stay exact.
 */
export function legacyUnitSystemPreset(
  defaults: UnitDimensionDefaults,
): UnitSystem {
  return defaults.volume;
}

/**
 * Module `unitSystem` column.
 * It is set only when volume, weight, and length are the same override,
 * including when every override is null.
 */
export function coherentModuleUnitSystem(
  overrides: DimensionOverrides,
): UnitSystem | null {
  if (
    overrides.volume === overrides.weight &&
    overrides.weight === overrides.length
  ) {
    return overrides.volume;
  }
  return null;
}

export function moduleOverrideLevel(
  overrides: DimensionOverrides,
): UnitSystemLevel {
  return {
    volume: overrides.volume,
    weight: overrides.weight,
    length: overrides.length,
  };
}

/**
 * A preset replaces every dimension, then a named dimension replaces that one.
 * A partial update keeps the current value for dimensions it does not name.
 */
export function applyInstanceUnitUpdate(
  current: UnitDimensionDefaults,
  update: DimensionUnitUpdate,
): UnitDimensionDefaults {
  const preset = update.unitSystem;
  return {
    volume: update.volumeUnitSystem ?? preset ?? current.volume,
    weight: update.weightUnitSystem ?? preset ?? current.weight,
    length: update.lengthUnitSystem ?? preset ?? current.length,
  };
}

export function instanceUpdateSpecifiesAll(
  update: DimensionUnitUpdate,
): boolean {
  if (update.unitSystem !== undefined) {
    return true;
  }
  return (
    update.volumeUnitSystem !== undefined &&
    update.weightUnitSystem !== undefined &&
    update.lengthUnitSystem !== undefined
  );
}

/**
 * `null` on a dimension clears that override. A `unitSystem` preset is applied
 * first, so `{ unitSystem: "IMPERIAL", weightUnitSystem: null }` sets volume
 * and length to imperial and clears weight.
 */
export function applyModuleUnitUpdate(
  current: DimensionOverrides,
  update: DimensionOverrideUpdate,
): DimensionOverrides {
  return {
    volume: nextOverride(
      current.volume,
      update.unitSystem,
      update.volumeUnitSystem,
    ),
    weight: nextOverride(
      current.weight,
      update.unitSystem,
      update.weightUnitSystem,
    ),
    length: nextOverride(
      current.length,
      update.unitSystem,
      update.lengthUnitSystem,
    ),
  };
}

export function moduleUpdateSpecifiesAll(
  update: DimensionOverrideUpdate,
): boolean {
  if (update.unitSystem !== undefined) {
    return true;
  }
  return (
    update.volumeUnitSystem !== undefined &&
    update.weightUnitSystem !== undefined &&
    update.lengthUnitSystem !== undefined
  );
}

function nextOverride(
  current: UnitSystem | null,
  preset: UnitSystem | null | undefined,
  dimension: UnitSystem | null | undefined,
): UnitSystem | null {
  if (dimension !== undefined) {
    return dimension;
  }
  if (preset !== undefined) {
    return preset;
  }
  return current;
}
