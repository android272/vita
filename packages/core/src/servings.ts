/**
 * Pure servings scaling.
 *
 * The function does not read a database, the filesystem, or the network.
 * Quantities and servings are exact decimals. The scaled quantity is
 * `quantity * toServings / fromServings`, rounded half away from zero to
 * 6 decimal places. A value that is exact in fewer places drops trailing zeros.
 */

const FRACTION_DIGITS = 6;
const SCALE = 10n ** BigInt(FRACTION_DIGITS);
const DECIMAL = /^\d{1,12}(\.\d{1,12})?$/;

export class InvalidServingsScaleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidServingsScaleError';
  }
}

/** One line to scale. `quantity` is a non-negative decimal. */
export interface ServingsScaleLine {
  readonly id: string;
  readonly quantity: string | number;
}

export interface ScaleServingsInput {
  readonly fromServings: string | number;
  readonly toServings: string | number;
  readonly lines: readonly ServingsScaleLine[];
}

export interface ScaledServingsLine {
  readonly id: string;
  readonly quantity: string;
}

export interface ScaleServingsResult {
  readonly fromServings: string;
  readonly toServings: string;
  /** `toServings / fromServings`, rounded the same way as quantities. */
  readonly factor: string;
  readonly lines: readonly ScaledServingsLine[];
}

interface Rational {
  readonly n: bigint;
  readonly d: bigint;
}

/**
 * Scale every line from `fromServings` to `toServings`.
 * Line order is preserved. The input is not changed.
 */
export function scaleServings(input: ScaleServingsInput): ScaleServingsResult {
  if (!isInput(input)) {
    throw new InvalidServingsScaleError(
      'Servings scale input must include fromServings, toServings, and lines.',
    );
  }
  const from = parsePositive(input.fromServings, 'fromServings');
  const to = parsePositive(input.toServings, 'toServings');
  const seen = new Set<string>();
  const lines = input.lines.map((line) => {
    if (!isLine(line)) {
      throw new InvalidServingsScaleError(
        'Each line must include an id and a quantity.',
      );
    }
    const id = line.id.trim();
    if (id === '') {
      throw new InvalidServingsScaleError('Line id is required.');
    }
    if (seen.has(id)) {
      throw new InvalidServingsScaleError(`Line id "${id}" is duplicated.`);
    }
    seen.add(id);
    const quantity = parseNonNegative(line.quantity, 'quantity');
    return {
      id,
      quantity: formatScaled(multiply(quantity, to, from), 'quantity'),
    };
  });
  return {
    fromServings: formatScaled(from, 'fromServings'),
    toServings: formatScaled(to, 'toServings'),
    factor: formatScaled(divide(to, from), 'factor'),
    lines,
  };
}

function isInput(value: ScaleServingsInput): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    'fromServings' in value &&
    'toServings' in value &&
    Array.isArray(value.lines)
  );
}

function isLine(value: ServingsScaleLine): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof value.id === 'string' &&
    (typeof value.quantity === 'string' || typeof value.quantity === 'number')
  );
}

function parsePositive(value: string | number, label: string): Rational {
  const rational = parseDecimal(value, label);
  if (rational.n === 0n) {
    throw new InvalidServingsScaleError(`${label} must be greater than zero.`);
  }
  return rational;
}

function parseNonNegative(value: string | number, label: string): Rational {
  return parseDecimal(value, label);
}

function parseDecimal(value: string | number, label: string): Rational {
  const text = decimalText(value, label);
  if (text.startsWith('-')) {
    throw new InvalidServingsScaleError(`${label} cannot be negative.`);
  }
  if (!DECIMAL.test(text)) {
    throw new InvalidServingsScaleError(
      `${label} must be a decimal with up to 12 digits and 12 decimal places.`,
    );
  }
  const [wholeRaw, fractionRaw] = text.split('.');
  const whole = wholeRaw ?? '0';
  const fraction = fractionRaw ?? '';
  const numerator = BigInt(`${whole}${fraction}`);
  const denominator = 10n ** BigInt(fraction.length);
  return reduce(numerator, denominator);
}

function decimalText(value: string | number, label: string): string {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new InvalidServingsScaleError(`${label} must be a finite number.`);
    }
    if (Object.is(value, -0)) {
      return '0';
    }
    return value.toString();
  }
  return value.trim();
}

function multiply(quantity: Rational, to: Rational, from: Rational): Rational {
  return reduce(quantity.n * to.n * from.d, quantity.d * to.d * from.n);
}

function divide(to: Rational, from: Rational): Rational {
  return reduce(to.n * from.d, to.d * from.n);
}

function reduce(numerator: bigint, denominator: bigint): Rational {
  if (denominator === 0n) {
    throw new InvalidServingsScaleError('Servings scale divided by zero.');
  }
  const divisor = gcd(numerator, denominator);
  return { n: numerator / divisor, d: denominator / divisor };
}

function gcd(left: bigint, right: bigint): bigint {
  let a = left < 0n ? -left : left;
  let b = right < 0n ? -right : right;
  while (b !== 0n) {
    const next = a % b;
    a = b;
    b = next;
  }
  return a === 0n ? 1n : a;
}

function formatScaled(value: Rational, label: string): string {
  if (value.n < 0n || value.d <= 0n) {
    throw new InvalidServingsScaleError(`${label} cannot be negative.`);
  }
  const numerator = value.n * SCALE;
  const quotient = numerator / value.d;
  const remainder = numerator % value.d;
  const roundUp = remainder * 2n >= value.d;
  const scaled = roundUp ? quotient + 1n : quotient;
  if (scaled === 0n && value.n !== 0n) {
    throw new InvalidServingsScaleError(
      `${label} is too small to represent after scaling.`,
    );
  }
  const text = scaled.toString().padStart(FRACTION_DIGITS + 1, '0');
  const whole = text
    .slice(0, text.length - FRACTION_DIGITS)
    .replace(/^0+(?=\d)/, '');
  if (whole.length > 12) {
    throw new InvalidServingsScaleError(
      `${label} is too large to represent after scaling.`,
    );
  }
  const fraction = text.slice(text.length - FRACTION_DIGITS).replace(/0+$/, '');
  return fraction === '' ? whole : `${whole}.${fraction}`;
}
