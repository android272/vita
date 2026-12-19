import {
  amountFromBase,
  amountInBase,
  assertFiniteAmount,
  type Quantity,
} from './convert.js';
import { InvalidUnitSystemError } from './errors.js';
import { ratAbsAtLeastOne, ratToNumber } from './rational.js';
import {
  isUnitSystem,
  requireUnit,
  type UnitId,
  type UnitSystem,
} from './units.js';

/**
 * Smallest to largest display units in each system.
 * Count units are not listed: they stay in the unit that was entered.
 */
const DISPLAY_LADDERS = {
  volume: {
    METRIC: ['mL', 'L'],
    IMPERIAL: ['tsp', 'tbsp', 'fl oz', 'cup', 'pint', 'quart', 'gallon'],
  },
  mass: {
    METRIC: ['mg', 'g', 'kg'],
    IMPERIAL: ['oz', 'lb'],
  },
  length: {
    METRIC: ['mm', 'cm', 'm'],
    IMPERIAL: ['in', 'ft'],
  },
} as const satisfies Record<
  'volume' | 'mass' | 'length',
  Record<UnitSystem, readonly UnitId[]>
>;

/**
 * Pick a display unit for `input` in `system` and rescale the amount.
 *
 * The chosen unit is the largest unit in that system whose absolute amount
 * is at least 1. When every unit is smaller than 1, the smallest unit is
 * used. The comparison is exact, before binary rounding, so 3 tsp is 1 tbsp
 * and 1500 mL is 1.5 L.
 *
 * Count units (each, pinch, dash, clove, slice) are returned unchanged.
 * Length uses millimeters, centimeters, and meters, or inches and feet.
 * Mass uses the same ladder for a kitchen weight and a body weight, so
 * 200 g stays grams and 150 lb stays pounds.
 * This function does not round. Use `formatQuantity` for a display string.
 */
export function displayQuantity(input: Quantity, system: UnitSystem): Quantity {
  if (typeof system !== 'string' || !isUnitSystem(system)) {
    throw new InvalidUnitSystemError(typeof system === 'string' ? system : '');
  }
  const unit = requireUnit(input.unit);
  assertFiniteAmount(input.amount);
  if (
    unit.dimension !== 'volume' &&
    unit.dimension !== 'mass' &&
    unit.dimension !== 'length'
  ) {
    return { amount: input.amount, unit: unit.id };
  }
  if (!unit.convertible || unit.factor === null) {
    return { amount: input.amount, unit: unit.id };
  }

  const ladder = DISPLAY_LADDERS[unit.dimension][system];
  const smallestId = ladder[0];
  if (smallestId === undefined) {
    throw new Error(`No display units for ${unit.dimension} in ${system}.`);
  }
  const base = amountInBase(input.amount, unit);
  let chosen = requireUnit(smallestId);
  for (let index = ladder.length - 1; index >= 0; index -= 1) {
    const candidateId = ladder[index];
    if (candidateId === undefined) {
      continue;
    }
    const candidate = requireUnit(candidateId);
    if (ratAbsAtLeastOne(amountFromBase(base, candidate))) {
      chosen = candidate;
      break;
    }
  }
  return {
    amount: ratToNumber(amountFromBase(base, chosen)),
    unit: chosen.id,
  };
}
