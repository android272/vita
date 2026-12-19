import { assertFiniteAmount, type Quantity } from './convert.js';
import { InvalidAmountError } from './errors.js';
import { ratFromNumber, rational, type Rational } from './rational.js';
import { requireUnit } from './units.js';

export interface FormatOptions {
  /**
   * Digits after the decimal point. The default is 3.
   * Half values round away from zero. Trailing zeros are removed.
   */
  readonly maxFractionDigits?: number;
  /** `symbol` uses the unit id (`cup`, `mL`). `name` uses singular or plural. */
  readonly style?: 'symbol' | 'name';
}

/**
 * Round `amount` half away from zero and format it without trailing zeros.
 * Rounding uses the exact rational of the binary64 value, so it follows the
 * number that was actually passed in.
 */
export function formatAmount(amount: number, maxFractionDigits = 3): string {
  assertFiniteAmount(amount);
  assertFractionDigits(maxFractionDigits);
  const exact = ratFromNumber(amount);
  const scale = 10n ** BigInt(maxFractionDigits);
  const scaled = rational(exact.n * scale, exact.d);
  return formatScaledInteger(roundHalfAwayFromZero(scaled), maxFractionDigits);
}

/** Format a quantity. This does not change the unit. */
export function formatQuantity(
  value: Quantity,
  options?: FormatOptions,
): string {
  const unit = requireUnit(value.unit);
  const digits = options?.maxFractionDigits ?? 3;
  const amountText = formatAmount(value.amount, digits);
  const style = options?.style ?? 'symbol';
  const label =
    style === 'name'
      ? amountText === '1' || amountText === '-1'
        ? unit.singular
        : unit.plural
      : unit.symbol;
  return `${amountText} ${label}`;
}

function assertFractionDigits(digits: number): void {
  if (!Number.isInteger(digits) || digits < 0 || digits > 12) {
    throw new InvalidAmountError(
      `maxFractionDigits must be an integer from 0 through 12, received ${String(digits)}.`,
    );
  }
}

function roundHalfAwayFromZero(value: Rational): bigint {
  const negative = value.n < 0n;
  const magnitude = negative ? -value.n : value.n;
  let whole = magnitude / value.d;
  const remainder = magnitude % value.d;
  if (remainder * 2n >= value.d) {
    whole += 1n;
  }
  return negative ? -whole : whole;
}

function formatScaledInteger(scaled: bigint, digits: number): string {
  const negative = scaled < 0n;
  const digitsText = (negative ? -scaled : scaled)
    .toString()
    .padStart(digits + 1, '0');
  const splitAt = digitsText.length - digits;
  const whole = digits === 0 ? digitsText : digitsText.slice(0, splitAt);
  const fraction =
    digits === 0 ? '' : digitsText.slice(splitAt).replace(/0+$/, '');
  const body = fraction.length > 0 ? `${whole}.${fraction}` : whole;
  if (body === '0') {
    return '0';
  }
  return negative ? `-${body}` : body;
}
