import type { UnitDimensionDefaults, UnitSystem } from '@vita/units';
import { legacyUnitSystemPreset } from './dimension-unit-system.js';

/** Legacy preset. See `legacyUnitSystemPreset`. */
export const UNIT_SYSTEM_SETTING_KEY = 'unitSystem';

export const VOLUME_UNIT_SYSTEM_KEY = 'volumeUnitSystem';

export const WEIGHT_UNIT_SYSTEM_KEY = 'weightUnitSystem';

export const LENGTH_UNIT_SYSTEM_KEY = 'lengthUnitSystem';

export const UNIT_SYSTEM_SETTING_KEYS = [
  UNIT_SYSTEM_SETTING_KEY,
  VOLUME_UNIT_SYSTEM_KEY,
  WEIGHT_UNIT_SYSTEM_KEY,
  LENGTH_UNIT_SYSTEM_KEY,
] as const;

export function instanceUnitSystemEntries(
  defaults: UnitDimensionDefaults,
): { key: string; value: UnitSystem }[] {
  return [
    { key: VOLUME_UNIT_SYSTEM_KEY, value: defaults.volume },
    { key: WEIGHT_UNIT_SYSTEM_KEY, value: defaults.weight },
    { key: LENGTH_UNIT_SYSTEM_KEY, value: defaults.length },
    { key: UNIT_SYSTEM_SETTING_KEY, value: legacyUnitSystemPreset(defaults) },
  ];
}
