import { convert, isUnitId, UnitError, type UnitId } from '@vita/units';
import {
  PANTRY_BELOW_ZERO_MESSAGE,
  PantryQuantityError,
  PantryUnitError,
} from './pantry.error.js';

const SCALE = 6;
const FACTOR = 10n ** BigInt(SCALE);

/**
 * Stored quantities use up to 6 decimal places.
 * Arithmetic stays on scaled integers so a subtraction cannot drift.
 */
export function canonicalDecimal(value: string): string {
  return formatScaled(parseScaled(value));
}

export function compareDecimal(left: string, right: string): number {
  const a = parseScaled(left);
  const b = parseScaled(right);
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

export function addDecimal(left: string, right: string): string {
  return formatScaled(parseScaled(left) + parseScaled(right));
}

export function subtractDecimal(left: string, right: string): string {
  const a = parseScaled(left);
  const b = parseScaled(right);
  if (b > a) {
    throw new PantryQuantityError(PANTRY_BELOW_ZERO_MESSAGE);
  }
  return formatScaled(a - b);
}

/**
 * Scale a stored quantity by cooked servings over the recipe's servings.
 * Uses the same 6-decimal integers as the rest of pantry arithmetic.
 */
export function scaleQuantity(
  quantity: string,
  cookedServings: string,
  recipeServings: string,
): string {
  const amount = parseScaled(quantity);
  const cooked = parseScaled(cookedServings);
  const stored = parseScaled(recipeServings);
  if (stored === 0n) {
    throw new PantryQuantityError('Recipe servings must be greater than zero.');
  }
  if (cooked === 0n) {
    throw new PantryQuantityError('Cooked servings must be greater than zero.');
  }
  const scaled = (amount * cooked + stored / 2n) / stored;
  if (scaled === 0n) {
    throw new PantryQuantityError(
      'Scaled ingredient quantity is smaller than the stored precision.',
    );
  }
  return formatScaled(scaled);
}

/**
 * Convert `amount` from `from` to `to` and round to the stored scale.
 * Same-unit values are returned unchanged. Incompatible units throw.
 */
export function convertQuantity(
  amount: string,
  from: string,
  to: string,
): string {
  const canonical = canonicalDecimal(amount);
  if (!isUnitId(from) || !isUnitId(to)) {
    throw new PantryUnitError('Unit must be a unit from the units package.');
  }
  if (from === to) {
    return canonical;
  }
  try {
    const converted = convert(
      { amount: Number(canonical), unit: from },
      to as UnitId,
    );
    return roundConverted(converted.amount);
  } catch (error: unknown) {
    if (error instanceof UnitError) {
      throw new PantryUnitError(error.message);
    }
    throw error;
  }
}

function roundConverted(amount: number): string {
  if (!Number.isFinite(amount)) {
    throw new PantryQuantityError('Converted quantity is not a finite number.');
  }
  if (amount < 0) {
    throw new PantryQuantityError(PANTRY_BELOW_ZERO_MESSAGE);
  }
  return canonicalDecimal(amount.toFixed(SCALE));
}

function parseScaled(value: string): bigint {
  const trimmed = value.trim();
  const match = /^(\d{1,10})(?:\.(\d+))?$/.exec(trimmed);
  if (match === null) {
    throw new PantryQuantityError(
      'Quantity must be a decimal with up to 10 digits and 6 decimal places.',
    );
  }
  const whole = BigInt(match[1] ?? '0');
  const fractionRaw = match[2] ?? '';
  if (fractionRaw.length > SCALE) {
    throw new PantryQuantityError(
      'Quantity must be a decimal with up to 10 digits and 6 decimal places.',
    );
  }
  const fraction = BigInt(fractionRaw.padEnd(SCALE, '0') || '0');
  return whole * FACTOR + fraction;
}

function formatScaled(value: bigint): string {
  if (value < 0n) {
    throw new PantryQuantityError(PANTRY_BELOW_ZERO_MESSAGE);
  }
  const whole = value / FACTOR;
  const fraction = (value % FACTOR)
    .toString()
    .padStart(SCALE, '0')
    .replace(/0+$/, '');
  if (fraction === '') {
    return whole.toString();
  }
  return `${whole.toString()}.${fraction}`;
}
