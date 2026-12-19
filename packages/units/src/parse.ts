import { quantity, type Quantity } from './convert.js';
import { UnknownUnitError, UnparseableQuantityError } from './errors.js';
import { ratAdd, ratToNumber, rational } from './rational.js';
import { unitIdForName } from './units.js';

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

const QUANTITY_PATTERN =
  /^(?:(\d+)\s+(\d+)\s*\/\s*(\d+)|(\d+)\s*-\s*(\d+)\s*\/\s*(\d+)|(\d+)\s*\/\s*(\d+)|(\d+(?:\.\d+)?|\.\d+))\s+(.+)$/u;

const EXAMPLE =
  'Use an amount and a unit, for example "1 1/2 cups" or "2.5 kg".';

/**
 * Parse a kitchen quantity.
 *
 * Accepted amounts are integers (`2`), decimals (`2.5`, `.5`), simple
 * fractions (`1/4`), mixed numbers (`1 1/2`), hyphenated mixed numbers
 * (`1-1/2`), and the common single-character Unicode fractions (`1½`).
 * A space is required between the amount and the unit. Unit names are
 * case-insensitive and accept the aliases on each unit (plurals included).
 *
 * The unit id on the result is canonical (`cup`, not `cups`; `each`, not
 * `count`; `mL`, not `ml`).
 */
export function parseQuantity(input: string): Quantity {
  if (typeof input !== 'string') {
    throw new UnparseableQuantityError('', 'Quantity text must be a string.');
  }
  const trimmed = input.trim();
  if (trimmed.length === 0) {
    throw new UnparseableQuantityError(input, 'The text is empty.');
  }
  const expanded = expandFractions(trimmed).replace(/\s+/g, ' ').trim();
  const match = QUANTITY_PATTERN.exec(expanded);
  if (match === null) {
    throw new UnparseableQuantityError(input, EXAMPLE);
  }
  const amount = amountFromMatch(input, match);
  const unitName = match[10];
  if (unitName === undefined || unitName.trim().length === 0) {
    throw new UnparseableQuantityError(input, EXAMPLE);
  }
  const unit = unitIdForName(unitName);
  if (unit === null) {
    throw new UnknownUnitError(unitName);
  }
  return quantity(amount, unit);
}

function amountFromMatch(input: string, match: RegExpExecArray): number {
  const mixed = readMixed(input, match[1], match[2], match[3]);
  if (mixed !== null) {
    return mixed;
  }
  const hyphenated = readMixed(input, match[4], match[5], match[6]);
  if (hyphenated !== null) {
    return hyphenated;
  }
  const fraction = readFraction(input, match[7], match[8]);
  if (fraction !== null) {
    return fraction;
  }
  const decimal = match[9];
  if (decimal !== undefined) {
    return readDecimal(input, decimal);
  }
  throw new UnparseableQuantityError(input, EXAMPLE);
}

function readMixed(
  input: string,
  wholeText: string | undefined,
  numeratorText: string | undefined,
  denominatorText: string | undefined,
): number | null {
  if (
    wholeText === undefined ||
    numeratorText === undefined ||
    denominatorText === undefined
  ) {
    return null;
  }
  const whole = readInteger(input, wholeText);
  const fraction = fractionRational(input, numeratorText, denominatorText);
  return ratToNumber(ratAdd(rational(BigInt(whole)), fraction));
}

function readFraction(
  input: string,
  numeratorText: string | undefined,
  denominatorText: string | undefined,
): number | null {
  if (numeratorText === undefined || denominatorText === undefined) {
    return null;
  }
  return ratToNumber(fractionRational(input, numeratorText, denominatorText));
}

function fractionRational(
  input: string,
  numeratorText: string,
  denominatorText: string,
) {
  const numerator = readInteger(input, numeratorText);
  const denominator = readInteger(input, denominatorText);
  if (denominator === 0) {
    throw new UnparseableQuantityError(
      input,
      'The fraction denominator is zero.',
    );
  }
  return rational(BigInt(numerator), BigInt(denominator));
}

function readInteger(input: string, text: string): number {
  if (text.length > 15) {
    throw new UnparseableQuantityError(
      input,
      'The amount has too many digits.',
    );
  }
  const value = Number(text);
  if (!Number.isSafeInteger(value)) {
    throw new UnparseableQuantityError(
      input,
      `The amount "${text}" is outside the safe integer range.`,
    );
  }
  return value;
}

function readDecimal(input: string, text: string): number {
  if (text.length > 40) {
    throw new UnparseableQuantityError(
      input,
      'The amount has too many digits.',
    );
  }
  const value = Number(text);
  if (!Number.isFinite(value)) {
    throw new UnparseableQuantityError(
      input,
      `The amount "${text}" is not a finite number.`,
    );
  }
  return value;
}

function expandFractions(text: string): string {
  let expanded = text;
  for (const [glyph, replacement] of Object.entries(UNICODE_FRACTIONS)) {
    expanded = expanded.replaceAll(glyph, replacement);
  }
  return expanded;
}
