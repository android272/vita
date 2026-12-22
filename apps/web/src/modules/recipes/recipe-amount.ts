/**
 * Kitchen amounts for recipe fields.
 * The API stores a decimal with at most 10 digits and 6 decimal places,
 * so fractions are converted to that shape.
 */

const UNICODE_FRACTIONS: Readonly<Record<string, string>> = {
  '½': ' 1/2',
  '⅓': ' 1/3',
  '⅔': ' 2/3',
  '¼': ' 1/4',
  '¾': ' 3/4',
  '⅕': ' 1/5',
  '⅖': ' 2/5',
  '⅗': ' 3/5',
  '⅘': ' 4/5',
  '⅙': ' 1/6',
  '⅚': ' 5/6',
  '⅛': ' 1/8',
  '⅜': ' 3/8',
  '⅝': ' 5/8',
  '⅞': ' 7/8',
};

const MIXED = /^(\d+)\s+(\d+)\s*\/\s*(\d+)$/;
const HYPHEN = /^(\d+)\s*-\s*(\d+)\s*\/\s*(\d+)$/;
const FRACTION = /^(\d+)\s*\/\s*(\d+)$/;
const DECIMAL = /^(?:(\d+)(?:\.(\d+))?|\.(\d+))$/;

export class RecipeAmountError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RecipeAmountError';
  }
}

interface Rational {
  n: bigint;
  d: bigint;
}

/**
 * Parse `1 1/2`, `3/4`, `0.5`, or `2` into the decimal string the API stores.
 */
export function parseKitchenAmount(input: string, label = 'Quantity'): string {
  if (typeof input !== 'string') {
    throw new RecipeAmountError(formatMessage(label));
  }
  if (/[\u0000-\u001F\u007F]/.test(input)) {
    throw new RecipeAmountError(`${label} cannot contain control characters.`);
  }
  const trimmed = input.trim();
  if (trimmed === '') {
    throw new RecipeAmountError(formatMessage(label));
  }
  if (trimmed.startsWith('-')) {
    throw new RecipeAmountError(`${label} cannot be negative.`);
  }
  const expanded = expandFractions(trimmed).replace(/\s+/g, ' ').trim();
  const amount = amountFrom(expanded, label);
  if (amount.n <= 0n) {
    throw new RecipeAmountError(`${label} must be greater than zero.`);
  }
  const formatted = formatRational(amount);
  if (formatted === '0') {
    throw new RecipeAmountError(`${label} must be greater than zero.`);
  }
  const whole = formatted.split('.')[0] ?? '';
  if (whole.length > 10) {
    throw new RecipeAmountError(
      `${label} must be 10 digits or fewer before the decimal.`,
    );
  }
  return formatted;
}

function formatMessage(label: string): string {
  return `${label} must be a number, decimal, or fraction such as 1 1/2.`;
}

function expandFractions(value: string): string {
  return value.replace(/[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]/gu, (character) => {
    return UNICODE_FRACTIONS[character] ?? character;
  });
}

function amountFrom(value: string, label: string): Rational {
  const mixed = MIXED.exec(value);
  if (mixed !== null) {
    return add(
      rational(readDigits(mixed[1], label), 1n),
      fraction(mixed[2], mixed[3], label),
    );
  }
  const hyphen = HYPHEN.exec(value);
  if (hyphen !== null) {
    return add(
      rational(readDigits(hyphen[1], label), 1n),
      fraction(hyphen[2], hyphen[3], label),
    );
  }
  const fractionMatch = FRACTION.exec(value);
  if (fractionMatch !== null) {
    return fraction(fractionMatch[1], fractionMatch[2], label);
  }
  const decimal = DECIMAL.exec(value);
  if (decimal !== null) {
    if (decimal[3] !== undefined) {
      return rational(
        readDigits(decimal[3], label),
        10n ** BigInt(decimal[3].length),
      );
    }
    const whole = decimal[1] ?? '0';
    const frac = decimal[2] ?? '';
    if (frac.length > 12) {
      throw new RecipeAmountError(
        `${label} must be 10 digits or fewer before the decimal.`,
      );
    }
    const digits = `${whole}${frac}`.replace(/^0+(?=\d)/, '');
    return rational(
      readDigits(digits === '' ? '0' : digits, label),
      10n ** BigInt(frac.length),
    );
  }
  throw new RecipeAmountError(formatMessage(label));
}

function fraction(
  numeratorText: string | undefined,
  denominatorText: string | undefined,
  label: string,
): Rational {
  const denominator = readDigits(denominatorText, label);
  if (denominator === 0n) {
    throw new RecipeAmountError(
      `${label} fraction cannot use a denominator of zero.`,
    );
  }
  return rational(readDigits(numeratorText, label), denominator);
}

function readDigits(text: string | undefined, label: string): bigint {
  if (text === undefined || !/^\d+$/.test(text)) {
    throw new RecipeAmountError(formatMessage(label));
  }
  if (text.length > 12) {
    throw new RecipeAmountError(
      `${label} must be 10 digits or fewer before the decimal.`,
    );
  }
  return BigInt(text);
}

function rational(numerator: bigint, denominator: bigint): Rational {
  if (denominator === 0n) {
    throw new RecipeAmountError(
      'Quantity fraction cannot use a denominator of zero.',
    );
  }
  const sign = denominator < 0n ? -1n : 1n;
  const divisor = gcd(numerator, denominator);
  return {
    n: (numerator / divisor) * sign,
    d: (denominator < 0n ? -denominator : denominator) / divisor,
  };
}

function add(left: Rational, right: Rational): Rational {
  return rational(left.n * right.d + right.n * left.d, left.d * right.d);
}

function gcd(left: bigint, right: bigint): bigint {
  let x = left < 0n ? -left : left;
  let y = right < 0n ? -right : right;
  while (y !== 0n) {
    const next = x % y;
    x = y;
    y = next;
  }
  return x === 0n ? 1n : x;
}

/** Up to 6 decimal places, half up, then trailing zeros removed. */
function formatRational(amount: Rational): string {
  const whole = amount.n / amount.d;
  let remainder = amount.n % amount.d;
  if (remainder === 0n) {
    return whole.toString();
  }
  const digits: number[] = [];
  for (let index = 0; index < 7; index += 1) {
    remainder *= 10n;
    digits.push(Number(remainder / amount.d));
    remainder %= amount.d;
  }
  const fractionDigits = digits.slice(0, 6);
  if ((digits[6] ?? 0) >= 5) {
    let carry = 1;
    for (let index = fractionDigits.length - 1; index >= 0; index -= 1) {
      const sum = (fractionDigits[index] ?? 0) + carry;
      if (sum === 10) {
        fractionDigits[index] = 0;
        carry = 1;
      } else {
        fractionDigits[index] = sum;
        carry = 0;
        break;
      }
    }
    if (carry === 1) {
      return (whole + 1n).toString();
    }
  }
  while (
    fractionDigits.length > 0 &&
    fractionDigits[fractionDigits.length - 1] === 0
  ) {
    fractionDigits.pop();
  }
  if (fractionDigits.length === 0) {
    return whole.toString();
  }
  return `${whole.toString()}.${fractionDigits.join('')}`;
}
