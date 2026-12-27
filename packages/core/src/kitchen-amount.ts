/**
 * Kitchen ingredient amounts.
 *
 * Users may type fractions (`1/3`, `1 1/2`) or decimals (`0.5`). The stored
 * decimal is for nutrition and pantry math. Format, ASCII display, and the
 * exact rational keep the original intent so scaling does not drift.
 */

export const RECIPE_QUANTITY_FORMATS = ['fraction', 'decimal'] as const;

export type RecipeQuantityFormat = (typeof RECIPE_QUANTITY_FORMATS)[number];

export class KitchenAmountError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'KitchenAmountError';
  }
}

export interface ParsedKitchenAmount {
  /** Decimal with at most 10 digits and 6 decimal places, for math. */
  readonly quantity: string;
  /** Keyboard-friendly ASCII: `1/3`, `1 1/2`, `0.5`. */
  readonly display: string;
  readonly format: RecipeQuantityFormat;
  readonly numerator: string;
  readonly denominator: string;
}

export interface ScaledKitchenAmount {
  readonly quantity: string;
  readonly display: string;
  readonly view: string;
  readonly format: RecipeQuantityFormat;
  readonly numerator: string;
  readonly denominator: string;
}

interface Rational {
  readonly n: bigint;
  readonly d: bigint;
}

const UNICODE_FRACTIONS: Readonly<Record<string, string>> = {
  '½': '1/2',
  '⅓': '1/3',
  '⅔': '2/3',
  '¼': '1/4',
  '¾': '3/4',
  '⅕': '1/5',
  '⅖': '2/5',
  '⅗': '3/5',
  '⅘': '4/5',
  '⅙': '1/6',
  '⅚': '5/6',
  '⅛': '1/8',
  '⅜': '3/8',
  '⅝': '5/8',
  '⅞': '7/8',
};

const PRETTY_FRACTIONS: Readonly<Record<string, string>> = {
  '1/2': '½',
  '1/3': '⅓',
  '2/3': '⅔',
  '1/4': '¼',
  '3/4': '¾',
  '1/8': '⅛',
  '3/8': '⅜',
  '5/8': '⅝',
  '7/8': '⅞',
};

const COOKING_DENOMINATORS = [2n, 3n, 4n, 8n, 16n] as const;

const MIXED = /^(\d+)\s+(\d+)\s*\/\s*(\d+)$/;
const HYPHEN = /^(\d+)\s*-\s*(\d+)\s*\/\s*(\d+)$/;
const FRACTION = /^(\d+)\s*\/\s*(\d+)$/;
const DECIMAL = /^(?:(\d+)(?:\.(\d+))?|\.(\d+))$/;
const UNICODE_FRACTION = /[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]/u;

/**
 * Replace pasted unicode cooking fractions with ASCII, leaving other text.
 * Safe to run while the user is still typing.
 */
export function expandUnicodeFractions(input: string): string {
  return input.replace(
    /[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]/gu,
    (character, offset: number, whole: string) => {
      const ascii = UNICODE_FRACTIONS[character] ?? character;
      const previous = offset > 0 ? (whole[offset - 1] ?? '') : '';
      if (previous !== '' && /\d/u.test(previous)) {
        return ` ${ascii}`;
      }
      return ascii;
    },
  );
}

/**
 * Parse `1 1/2`, `3/4`, `0.5`, or `2` into the decimal string the API stores
 * for servings and other decimal-only fields.
 */
export function parseKitchenAmount(input: string, label = 'Quantity'): string {
  return parseIngredientAmount(input, label).quantity;
}

/** Parse an ingredient amount, keeping fraction vs decimal intent. */
export function parseIngredientAmount(
  input: unknown,
  label = 'Quantity',
): ParsedKitchenAmount {
  const source = amountSource(input, label);
  if (hasControlCharacter(source)) {
    throw new KitchenAmountError(`${label} cannot contain control characters.`);
  }
  const trimmed = source.trim();
  if (trimmed === '') {
    throw new KitchenAmountError(formatMessage(label));
  }
  if (trimmed.startsWith('-')) {
    throw new KitchenAmountError(`${label} cannot be negative.`);
  }
  const hadUnicode = UNICODE_FRACTION.test(trimmed);
  const expanded = expandUnicodeFractions(trimmed).replace(/\s+/g, ' ').trim();
  const parsed = amountFrom(expanded, label);
  if (parsed.rational.n <= 0n) {
    throw new KitchenAmountError(`${label} must be greater than zero.`);
  }
  const quantity = formatDecimal(parsed.rational, 6);
  if (quantity === '0') {
    throw new KitchenAmountError(`${label} must be greater than zero.`);
  }
  const whole = quantity.split('.')[0] ?? '';
  if (whole.length > 10) {
    throw new KitchenAmountError(
      `${label} must be 10 digits or fewer before the decimal.`,
    );
  }
  const format: RecipeQuantityFormat =
    parsed.kind === 'fraction' || hadUnicode ? 'fraction' : 'decimal';
  return {
    quantity,
    display: parsed.display,
    format,
    numerator: parsed.rational.n.toString(),
    denominator: parsed.rational.d.toString(),
  };
}

/** Pretty unicode for recipe view. Decimal-formatted values stay decimals. */
export function formatIngredientAmountView(
  display: string,
  format: RecipeQuantityFormat,
): string {
  if (format !== 'fraction') {
    return display;
  }
  return prettyAsciiAmount(display);
}

/** ASCII amount for the recipe editor. Never returns unicode glyphs. */
export function formatIngredientAmountEdit(display: string): string {
  return parseIngredientAmount(display).display;
}

/**
 * Scale one ingredient amount from `fromServings` to `toServings`.
 * Fraction-formatted lines use exact rational arithmetic.
 */
export function scaleIngredientAmount(input: {
  readonly display: string;
  readonly format: RecipeQuantityFormat;
  readonly numerator: string;
  readonly denominator: string;
  readonly quantity: string;
  readonly fromServings: string;
  readonly toServings: string;
}): ScaledKitchenAmount {
  const from = parsePositiveDecimal(input.fromServings, 'fromServings');
  const to = parsePositiveDecimal(input.toServings, 'toServings');
  if (input.format === 'fraction') {
    const base = rational(
      readBigInt(input.numerator, 'numerator'),
      readBigInt(input.denominator, 'denominator'),
    );
    const scaled = rational(base.n * to.n * from.d, base.d * to.d * from.n);
    return formatScaledFraction(scaled);
  }
  const base = parseNonNegativeDecimal(input.quantity, 'quantity');
  const scaled = rational(base.n * to.n * from.d, base.d * to.d * from.n);
  const quantity = formatDecimal(scaled, 6);
  return {
    quantity,
    display: quantity,
    view: quantity,
    format: 'decimal',
    numerator: scaled.n.toString(),
    denominator: scaled.d.toString(),
  };
}

function formatScaledFraction(scaled: Rational): ScaledKitchenAmount {
  const quantity = formatDecimal(scaled, 6);
  if (scaled.d === 1n) {
    const display = scaled.n.toString();
    return {
      quantity,
      display,
      view: display,
      format: 'fraction',
      numerator: scaled.n.toString(),
      denominator: '1',
    };
  }
  const cooking = asCookingFraction(scaled);
  if (cooking !== null) {
    const display = asciiFromRational(cooking);
    return {
      quantity,
      display,
      view: prettyAsciiAmount(display),
      format: 'fraction',
      numerator: cooking.n.toString(),
      denominator: cooking.d.toString(),
    };
  }
  const decimal = formatDecimal(scaled, 3);
  return {
    quantity,
    display: decimal,
    view: decimal,
    format: 'decimal',
    numerator: scaled.n.toString(),
    denominator: scaled.d.toString(),
  };
}

function asCookingFraction(value: Rational): Rational | null {
  for (const denominator of COOKING_DENOMINATORS) {
    if (value.d === denominator) {
      return value;
    }
    if (denominator % value.d === 0n) {
      const factor = denominator / value.d;
      return rational(value.n * factor, denominator);
    }
  }
  return null;
}

function asciiFromRational(value: Rational): string {
  if (value.d === 1n) {
    return value.n.toString();
  }
  const whole = value.n / value.d;
  const remainder = value.n % value.d;
  if (whole === 0n) {
    return `${remainder.toString()}/${value.d.toString()}`;
  }
  if (remainder === 0n) {
    return whole.toString();
  }
  return `${whole.toString()} ${remainder.toString()}/${value.d.toString()}`;
}

function prettyAsciiAmount(display: string): string {
  const mixed = MIXED.exec(display);
  if (mixed !== null) {
    const fraction = `${mixed[2]}/${mixed[3]}`;
    const glyph = PRETTY_FRACTIONS[fraction];
    return glyph === undefined ? display : `${mixed[1]} ${glyph}`;
  }
  const fraction = FRACTION.exec(display);
  if (fraction !== null) {
    const key = `${fraction[1]}/${fraction[2]}`;
    return PRETTY_FRACTIONS[key] ?? display;
  }
  return display;
}

function amountSource(value: unknown, label: string): string {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new KitchenAmountError(`${label} must be a finite number.`);
    }
    if (Object.is(value, -0)) {
      return '0';
    }
    return value.toString();
  }
  if (typeof value === 'string') {
    return value;
  }
  throw new KitchenAmountError(formatMessage(label));
}

function formatMessage(label: string): string {
  return `${label} must be a number, decimal, or fraction such as 1 1/2.`;
}

function hasControlCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0);
    if (code !== undefined && (code <= 31 || code === 127)) {
      return true;
    }
  }
  return false;
}

interface ParsedAmount {
  readonly rational: Rational;
  readonly display: string;
  readonly kind: 'fraction' | 'decimal';
}

function amountFrom(value: string, label: string): ParsedAmount {
  const mixed = MIXED.exec(value);
  if (mixed !== null) {
    const wholeText = mixed[1] ?? '0';
    const numeratorText = mixed[2] ?? '0';
    const denominatorText = mixed[3] ?? '1';
    const whole = readDigits(wholeText, label);
    const part = fraction(numeratorText, denominatorText, label);
    return {
      rational: add(rational(whole, 1n), part),
      display: `${wholeText.replace(/^0+(?=\d)/, '')} ${numeratorText}/${denominatorText}`,
      kind: 'fraction',
    };
  }
  const hyphen = HYPHEN.exec(value);
  if (hyphen !== null) {
    const wholeText = hyphen[1] ?? '0';
    const numeratorText = hyphen[2] ?? '0';
    const denominatorText = hyphen[3] ?? '1';
    const whole = readDigits(wholeText, label);
    const part = fraction(numeratorText, denominatorText, label);
    return {
      rational: add(rational(whole, 1n), part),
      display: `${wholeText.replace(/^0+(?=\d)/, '')} ${numeratorText}/${denominatorText}`,
      kind: 'fraction',
    };
  }
  const fractionMatch = FRACTION.exec(value);
  if (fractionMatch !== null) {
    const numeratorText = fractionMatch[1] ?? '0';
    const denominatorText = fractionMatch[2] ?? '1';
    const part = fraction(numeratorText, denominatorText, label);
    return {
      rational: part,
      display:
        part.d === 1n
          ? part.n.toString()
          : `${numeratorText}/${denominatorText}`,
      kind: part.d === 1n ? 'decimal' : 'fraction',
    };
  }
  const decimal = DECIMAL.exec(value);
  if (decimal !== null) {
    if (decimal[3] !== undefined) {
      const digits = decimal[3];
      return {
        rational: rational(
          readDigits(digits, label),
          10n ** BigInt(digits.length),
        ),
        display: `.${digits}`,
        kind: 'decimal',
      };
    }
    const whole = decimal[1] ?? '0';
    const frac = decimal[2] ?? '';
    if (frac.length > 12) {
      throw new KitchenAmountError(
        `${label} must be 10 digits or fewer before the decimal.`,
      );
    }
    const digits = `${whole}${frac}`.replace(/^0+(?=\d)/, '');
    const rationalValue = rational(
      readDigits(digits === '' ? '0' : digits, label),
      10n ** BigInt(frac.length),
    );
    const display = frac === '' ? whole : `${whole}.${frac}`;
    return {
      rational: rationalValue,
      display,
      kind: 'decimal',
    };
  }
  throw new KitchenAmountError(formatMessage(label));
}

function fraction(
  numeratorText: string | undefined,
  denominatorText: string | undefined,
  label: string,
): Rational {
  const denominator = readDigits(denominatorText, label);
  if (denominator === 0n) {
    throw new KitchenAmountError(
      `${label} fraction cannot use a denominator of zero.`,
    );
  }
  return rational(readDigits(numeratorText, label), denominator);
}

function readDigits(text: string | undefined, label: string): bigint {
  if (text === undefined || !/^\d+$/.test(text)) {
    throw new KitchenAmountError(formatMessage(label));
  }
  if (text.length > 12) {
    throw new KitchenAmountError(
      `${label} must be 10 digits or fewer before the decimal.`,
    );
  }
  return BigInt(text);
}

function readBigInt(text: string, label: string): bigint {
  if (!/^\d+$/.test(text)) {
    throw new KitchenAmountError(`${label} must be a positive integer.`);
  }
  return BigInt(text);
}

function parsePositiveDecimal(value: string, label: string): Rational {
  const parsed = parseNonNegativeDecimal(value, label);
  if (parsed.n === 0n) {
    throw new KitchenAmountError(`${label} must be greater than zero.`);
  }
  return parsed;
}

function parseNonNegativeDecimal(value: string, label: string): Rational {
  const text = value.trim();
  if (text.startsWith('-')) {
    throw new KitchenAmountError(`${label} cannot be negative.`);
  }
  if (!/^\d{1,12}(\.\d{1,12})?$/.test(text)) {
    throw new KitchenAmountError(
      `${label} must be a decimal with up to 12 digits and 12 decimal places.`,
    );
  }
  const [wholeRaw, fractionRaw] = text.split('.');
  const whole = wholeRaw ?? '0';
  const fraction = fractionRaw ?? '';
  return rational(
    BigInt(`${whole}${fraction}`),
    10n ** BigInt(fraction.length),
  );
}

function rational(numerator: bigint, denominator: bigint): Rational {
  if (denominator === 0n) {
    throw new KitchenAmountError(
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

/** Half up, then trailing zeros removed. */
function formatDecimal(amount: Rational, places: number): string {
  const whole = amount.n / amount.d;
  let remainder = amount.n % amount.d;
  if (remainder === 0n) {
    return whole.toString();
  }
  const digits: number[] = [];
  for (let index = 0; index < places + 1; index += 1) {
    remainder *= 10n;
    digits.push(Number(remainder / amount.d));
    remainder %= amount.d;
  }
  const fractionDigits = digits.slice(0, places);
  if ((digits[places] ?? 0) >= 5) {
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
