import {
  guessUnitSystem,
  guessUnitSystemDefaults,
  type UnitDimensionDefaults,
  type UnitSystem,
} from '@vita/units';
import type { SetupBody } from './setup-body.js';

/**
 * Instance default chosen at first-run setup.
 * An explicit unitSystem wins. Otherwise the locale or region is guessed.
 * A missing or unparseable locale is metric.
 * Per-dimension fields are ignored here. Use `resolveSetupUnitDefaults`.
 */
export function resolveSetupUnitSystem(body: SetupBody): UnitSystem {
  if (body.unitSystem !== undefined) {
    return body.unitSystem;
  }
  return guessUnitSystem(body.locale);
}

/**
 * Volume, weight, and length chosen at first-run setup.
 * An explicit dimension wins, then the unitSystem preset, then the locale.
 * A missing or unparseable locale is metric for every unset dimension.
 */
export function resolveSetupUnitDefaults(
  body: SetupBody,
): UnitDimensionDefaults {
  const guessed = guessUnitSystemDefaults(body.locale);
  const preset = body.unitSystem;
  return {
    volume: body.volumeUnitSystem ?? preset ?? guessed.volume,
    weight: body.weightUnitSystem ?? preset ?? guessed.weight,
    length: body.lengthUnitSystem ?? preset ?? guessed.length,
  };
}
