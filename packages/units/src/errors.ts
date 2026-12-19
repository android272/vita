export const UNIT_ERROR_CODES = [
  'UNKNOWN_UNIT',
  'INVALID_AMOUNT',
  'INVALID_DENSITY',
  'INCOMPATIBLE_DIMENSION',
  'NON_CONVERTIBLE',
  'UNPARSEABLE',
  'INVALID_UNIT_SYSTEM',
] as const;

export type UnitErrorCode = (typeof UNIT_ERROR_CODES)[number];

/**
 * Base class for every failure in `@vita/units`.
 * Conversions and parsing throw one of the subclasses. They do not return a
 * guessed number.
 */
export class UnitError extends Error {
  readonly code: UnitErrorCode;

  constructor(code: UnitErrorCode, message: string) {
    super(message);
    this.name = new.target.name;
    this.code = code;
  }
}

export class UnknownUnitError extends UnitError {
  readonly unit: string;

  constructor(unit: string) {
    const label = preview(unit);
    super(
      'UNKNOWN_UNIT',
      `Unknown unit "${label}". Expected a volume unit (tsp, tbsp, fl oz, cup, pint, quart, gallon, mL, L), a mass unit (mg, g, kg, oz, lb), or a count (each, pinch, dash, clove, slice).`,
    );
    this.unit = label;
  }
}

export class InvalidAmountError extends UnitError {
  constructor(message: string) {
    super('INVALID_AMOUNT', message);
  }
}

export class InvalidDensityError extends UnitError {
  constructor(message: string) {
    super('INVALID_DENSITY', message);
  }
}

export class IncompatibleDimensionError extends UnitError {
  readonly from: string;
  readonly to: string;

  constructor(from: string, to: string) {
    super(
      'INCOMPATIBLE_DIMENSION',
      `Cannot convert ${from} to ${to} without a density. Pass a positive mass-per-volume density (for example 1 g per 1 mL) to convert between volume and mass.`,
    );
    this.from = from;
    this.to = to;
  }
}

export class NonConvertibleUnitError extends UnitError {
  readonly from: string;
  readonly to: string;

  constructor(from: string, to: string) {
    super(
      'NON_CONVERTIBLE',
      `Cannot convert ${from} to ${to}. Cooking counts (each, pinch, dash, clove, slice) do not convert to each other or to volume or mass.`,
    );
    this.from = from;
    this.to = to;
  }
}

export class UnparseableQuantityError extends UnitError {
  readonly input: string;

  constructor(input: string, detail: string) {
    const label = preview(input);
    super('UNPARSEABLE', `Cannot parse "${label}" as a quantity. ${detail}`);
    this.input = label;
  }
}

export class InvalidUnitSystemError extends UnitError {
  readonly system: string;

  constructor(system: string) {
    const label = preview(system);
    super(
      'INVALID_UNIT_SYSTEM',
      `Unknown unit system "${label}". Expected IMPERIAL or METRIC.`,
    );
    this.system = label;
  }
}

function preview(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 80) {
    return trimmed;
  }
  return `${trimmed.slice(0, 77)}...`;
}
