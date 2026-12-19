import { InvalidAmountError } from './errors.js';

/**
 * Exact ratio `n / d` in lowest terms. `d` is always positive.
 * Unit conversion stays in rationals until the public API returns a number,
 * so identities such as 3 tsp = 1 tbsp are exact integers rather than
 * near-misses from binary64 factors.
 */
export interface Rational {
  readonly n: bigint;
  readonly d: bigint;
}

const ZERO: Rational = { n: 0n, d: 1n };

const HIDDEN_BIT = 1n << 52n;
const TWO_53 = 1n << 53n;
const TWO_54 = 1n << 54n;

export function rational(
  numerator: bigint,
  denominator: bigint = 1n,
): Rational {
  if (denominator === 0n) {
    throw new Error('Rational denominator must not be zero.');
  }
  if (numerator === 0n) {
    return ZERO;
  }
  let n = numerator;
  let d = denominator;
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  const divisor = gcd(n, d);
  return { n: n / divisor, d: d / divisor };
}

export function ratMul(left: Rational, right: Rational): Rational {
  return rational(left.n * right.n, left.d * right.d);
}

export function ratDiv(left: Rational, right: Rational): Rational {
  if (right.n === 0n) {
    throw new InvalidAmountError('Cannot divide by zero.');
  }
  return rational(left.n * right.d, left.d * right.n);
}

export function ratAdd(left: Rational, right: Rational): Rational {
  return rational(left.n * right.d + right.n * left.d, left.d * right.d);
}

/** True when `|value| >= 1`, compared exactly (no binary64 rounding). */
export function ratAbsAtLeastOne(value: Rational): boolean {
  const magnitude = value.n < 0n ? -value.n : value.n;
  return magnitude >= value.d;
}

/**
 * Exact rational for a binary64 value. Rejects NaN and infinities.
 * `-0` becomes zero.
 */
export function ratFromNumber(value: number): Rational {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new InvalidAmountError(
      `Amount must be a finite number, received ${formatReceived(value)}.`,
    );
  }
  if (value === 0) {
    return ZERO;
  }
  const negative = value < 0;
  const bits = floatToBits(Math.abs(value));
  const exponentField = Number((bits >> 52n) & 0x7ffn);
  const fraction = bits & 0xfffffffffffffn;
  let significand: bigint;
  let power: number;
  if (exponentField === 0) {
    significand = fraction;
    power = -1074;
  } else {
    significand = fraction | HIDDEN_BIT;
    power = exponentField - 1023 - 52;
  }
  const magnitude =
    power >= 0
      ? rational(significand << BigInt(power), 1n)
      : rational(significand, 1n << BigInt(-power));
  if (!negative) {
    return magnitude;
  }
  return rational(-magnitude.n, magnitude.d);
}

/**
 * Nearest binary64 value. Ties use IEEE 754 round-ties-to-even.
 * Integer results that fit in a safe integer are exact.
 * Overflow throws {@link InvalidAmountError} instead of returning Infinity.
 */
export function ratToNumber(value: Rational): number {
  if (value.d === 0n) {
    throw new Error('Rational denominator must not be zero.');
  }
  if (value.n === 0n) {
    return 0;
  }
  const negative = value.n < 0n;
  const numerator = negative ? -value.n : value.n;
  const magnitude = positiveRatioToNumber(numerator, value.d);
  return negative ? -magnitude : magnitude;
}

function positiveRatioToNumber(numerator: bigint, denominator: bigint): number {
  if (
    isExactlyRepresentable(numerator) &&
    isExactlyRepresentable(denominator)
  ) {
    const magnitude = Number(numerator) / Number(denominator);
    if (!Number.isFinite(magnitude)) {
      throw new InvalidAmountError(
        'Converted amount is outside the finite number range.',
      );
    }
    return magnitude;
  }

  // floor(log2(n)) - floor(log2(d)) is floor(log2(n/d)) or one more.
  // Starting one below that estimate is therefore floor(log2) or one below it.
  const logEstimate = bitLength(numerator) - bitLength(denominator);
  let exponent = logEstimate - 1;
  let scaled = scaledDivision(numerator, denominator, exponent);
  if (scaled.quotient >= TWO_54) {
    exponent += 1;
    scaled = scaledDivision(numerator, denominator, exponent);
  }
  if (scaled.quotient < TWO_53 || scaled.quotient >= TWO_54) {
    throw new Error(
      `Failed to normalize rational ${numerator.toString()}/${denominator.toString()}.`,
    );
  }

  if (exponent < -1022) {
    return subnormalToNumber(
      scaled.quotient,
      scaled.remainder,
      scaled.divisor,
      exponent,
    );
  }

  let significand = scaled.quotient >> 1n;
  const roundBit = (scaled.quotient & 1n) === 1n;
  const sticky = scaled.remainder !== 0n;
  if (roundBit && (sticky || (significand & 1n) === 1n)) {
    significand += 1n;
  }
  if (significand === TWO_53) {
    significand = HIDDEN_BIT;
    exponent += 1;
  }
  if (exponent > 1023) {
    throw new InvalidAmountError(
      'Converted amount is outside the finite number range.',
    );
  }
  return encodeNormal(exponent, significand);
}

function subnormalToNumber(
  quotient: bigint,
  remainder: bigint,
  divisor: bigint,
  exponent: number,
): number {
  // value = (quotient + remainder/divisor) * 2^(exponent - 53)
  // subnormal mantissa = round(value * 2^1074)
  const shift = -(exponent + 1021);
  if (shift <= 0) {
    throw new Error(
      `Expected a subnormal shift, received ${shift.toString()}.`,
    );
  }
  const window = 1n << BigInt(shift);
  const half = window >> 1n;
  const dropped = quotient & (window - 1n);
  let mantissa = quotient >> BigInt(shift);
  const droppedExtended = dropped * divisor + remainder;
  const halfExtended = half * divisor;
  const above = droppedExtended > halfExtended;
  const tie = droppedExtended === halfExtended;
  if (above || (tie && (mantissa & 1n) === 1n)) {
    mantissa += 1n;
  }
  if (mantissa <= 0n) {
    return 0;
  }
  if (mantissa >= HIDDEN_BIT) {
    return encodeNormal(-1022, HIDDEN_BIT);
  }
  return encodeSubnormal(mantissa);
}

function scaledDivision(
  numerator: bigint,
  denominator: bigint,
  exponent: number,
): { quotient: bigint; remainder: bigint; divisor: bigint } {
  const shift = 53 - exponent;
  if (shift >= 0) {
    const scaled = numerator << BigInt(shift);
    return {
      quotient: scaled / denominator,
      remainder: scaled % denominator,
      divisor: denominator,
    };
  }
  const divisor = denominator << BigInt(-shift);
  return {
    quotient: numerator / divisor,
    remainder: numerator % divisor,
    divisor,
  };
}

function encodeNormal(exponent: number, significand: bigint): number {
  if (significand < HIDDEN_BIT || significand >= TWO_53) {
    throw new Error('Normal significand is out of range.');
  }
  const mantissa = significand - HIDDEN_BIT;
  const bits = (BigInt(exponent + 1023) << 52n) | mantissa;
  return bitsToFloat(bits);
}

function encodeSubnormal(mantissa: bigint): number {
  if (mantissa <= 0n || mantissa >= HIDDEN_BIT) {
    throw new Error('Subnormal mantissa is out of range.');
  }
  return bitsToFloat(mantissa);
}

function isExactlyRepresentable(value: bigint): boolean {
  if (value < 0n) {
    value = -value;
  }
  if (value <= BigInt(Number.MAX_SAFE_INTEGER)) {
    return true;
  }
  let rest = value;
  while ((rest & 1n) === 0n) {
    rest >>= 1n;
  }
  if (bitLength(rest) > 53) {
    return false;
  }
  return bitLength(value) - 1 <= 1023;
}

function bitLength(value: bigint): number {
  if (value < 0n) {
    value = -value;
  }
  if (value === 0n) {
    return 0;
  }
  return value.toString(2).length;
}

function gcd(left: bigint, right: bigint): bigint {
  let a = left < 0n ? -left : left;
  let b = right < 0n ? -right : right;
  while (b !== 0n) {
    const next = a % b;
    a = b;
    b = next;
  }
  return a;
}

function floatToBits(value: number): bigint {
  const buffer = new ArrayBuffer(8);
  const view = new DataView(buffer);
  view.setFloat64(0, value, false);
  return view.getBigUint64(0, false);
}

function bitsToFloat(bits: bigint): number {
  const buffer = new ArrayBuffer(8);
  const view = new DataView(buffer);
  view.setBigUint64(0, bits, false);
  return view.getFloat64(0, false);
}

function formatReceived(value: unknown): string {
  if (typeof value === 'number') {
    return Number.isNaN(value) ? 'NaN' : String(value);
  }
  if (typeof value === 'string') {
    return JSON.stringify(value);
  }
  return typeof value;
}
