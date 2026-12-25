import { NutritionIngestionError } from './nutrition-ingestion.error.js';

const DECIMAL = /^(\d{1,10})(?:\.(\d{1,6}))?$/;
const NUTRIENT_AMOUNT =
  /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?$/;
const SCALE = 6;
const SCALE_FACTOR = 1_000_000n;
const MAX_WHOLE_DIGITS = 10;
const MAX_EXPONENT = 100;

/**
 * Canonical decimal text for DECIMAL(16, 6).
 * "2.0" becomes "2". "00.50" becomes "0.5". A value that does not fit is an error.
 */
export function normalizeDecimal(raw: string): string {
  const trimmed = raw.trim();
  const match = DECIMAL.exec(trimmed);
  if (match === null) {
    throw new NutritionIngestionError(
      `Value "${trimmed}" is not a decimal with up to 10 digits and 6 decimal places.`,
    );
  }
  return formatScaled(parseStrictScaled(match));
}

/**
 * Nutrient amounts may use scientific notation or more than 6 decimal places.
 * Expand and round half-up to 6 places with integer arithmetic.
 * A negative amount is skipped (null), the same way a blank amount is skipped.
 */
export function normalizeNutrientAmount(raw: string): string | null {
  const trimmed = raw.trim();
  const parsed = parseNutrientAmount(trimmed);
  if (parsed.negative && parsed.significand !== 0n) {
    return null;
  }
  const scaled = roundToScale(parsed.significand, parsed.exponent);
  const wholeDigits = scaled === 0n ? 1 : scaled.toString().length - SCALE;
  if (wholeDigits > MAX_WHOLE_DIGITS) {
    throw new NutritionIngestionError(
      `Value "${trimmed}" is not a decimal with up to 10 digits and 6 decimal places.`,
    );
  }
  return formatScaled(scaled);
}

export function isPositiveDecimal(value: string): boolean {
  return value !== '0';
}

function parseStrictScaled(match: RegExpExecArray): bigint {
  const whole = match[1]!.replace(/^0+(?=\d)/, '');
  const fraction = (match[2] ?? '').padEnd(SCALE, '0');
  return (
    BigInt(whole) * SCALE_FACTOR + BigInt(fraction === '' ? '0' : fraction)
  );
}

function parseNutrientAmount(trimmed: string): {
  negative: boolean;
  significand: bigint;
  exponent: number;
} {
  const match = NUTRIENT_AMOUNT.exec(trimmed);
  if (match === null) {
    throw new NutritionIngestionError(
      `Value "${trimmed}" is not a decimal with up to 10 digits and 6 decimal places.`,
    );
  }
  const negative = match[1] === '-';
  const whole = match[2] ?? '';
  const fraction = match[3] ?? match[4] ?? '';
  const exponentRaw = match[5];
  const exponent =
    exponentRaw === undefined ? 0 : Number.parseInt(exponentRaw, 10);
  if (!Number.isInteger(exponent) || Math.abs(exponent) > MAX_EXPONENT) {
    throw new NutritionIngestionError(
      `Value "${trimmed}" is not a decimal with up to 10 digits and 6 decimal places.`,
    );
  }
  const digits = `${whole}${fraction}`.replace(/^0+(?=\d)/, '');
  const significand = digits === '' ? 0n : BigInt(digits);
  return {
    negative,
    significand,
    exponent: exponent - fraction.length,
  };
}

function roundToScale(significand: bigint, exponent: number): bigint {
  const shift = exponent + SCALE;
  if (shift >= 0) {
    return significand * 10n ** BigInt(shift);
  }
  return divRoundHalfUp(significand, 10n ** BigInt(-shift));
}

function divRoundHalfUp(value: bigint, divisor: bigint): bigint {
  const quotient = value / divisor;
  const remainder = value % divisor;
  if (remainder * 2n >= divisor) {
    return quotient + 1n;
  }
  return quotient;
}

function formatScaled(scaled: bigint): string {
  const whole = scaled / SCALE_FACTOR;
  const fraction = (scaled % SCALE_FACTOR)
    .toString()
    .padStart(SCALE, '0')
    .replace(/0+$/, '');
  if (fraction === '') {
    return whole.toString();
  }
  return `${whole.toString()}.${fraction}`;
}
