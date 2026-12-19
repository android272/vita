import { guessUnitSystem, type UnitSystem } from '@vita/units';
import type { SetupBody } from './setup-body.js';

/**
 * Instance default chosen at first-run setup.
 * An explicit unitSystem wins. Otherwise the locale or region is guessed.
 * A missing or unparseable locale is metric.
 */
export function resolveSetupUnitSystem(body: SetupBody): UnitSystem {
  if (body.unitSystem !== undefined) {
    return body.unitSystem;
  }
  return guessUnitSystem(body.locale);
}
