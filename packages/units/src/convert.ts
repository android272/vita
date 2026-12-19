import {
  IncompatibleDimensionError,
  InvalidAmountError,
  InvalidDensityError,
  NonConvertibleUnitError,
} from './errors.js';
import {
  ratDiv,
  ratFromNumber,
  ratMul,
  ratToNumber,
  rational,
  type Rational,
} from './rational.js';
import {
  isMassUnit,
  isVolumeUnit,
  requireUnit,
  type MassUnitId,
  type UnitId,
  type UnitRecord,
  type VolumeUnitId,
} from './units.js';

export interface Quantity<U extends UnitId = UnitId> {
  readonly amount: number;
  readonly unit: U;
}

/**
 * Explicit mass per volume. Vita never assumes a density (water included).
 * `mass` and `volume` must both be positive finite quantities.
 */
export interface Density {
  readonly mass: Quantity<MassUnitId>;
  readonly volume: Quantity<VolumeUnitId>;
}

export interface ConvertOptions {
  /**
   * Required only when converting volume to mass or mass to volume.
   * Ignored for a same-dimension conversion after it has been validated.
   */
  readonly density?: Density;
}

/** 1 mg = 1/1000 g. Multiplying milligrams by this ratio yields grams. */
const GRAMS_PER_MILLIGRAM = rational(1n, 1000n);

export function quantity<U extends UnitId>(
  amount: number,
  unit: U,
): Quantity<U> {
  assertFiniteAmount(amount);
  requireUnit(unit);
  return { amount, unit };
}

export function density(
  mass: Quantity<MassUnitId>,
  volume: Quantity<VolumeUnitId>,
): Density {
  assertDensity(mass, volume);
  return { mass, volume };
}

/**
 * Convert `input` to `to`.
 *
 * Same dimension (volume to volume, or mass to mass) converts exactly via
 * rational factors, then returns the nearest binary64 value.
 * Volume and mass convert only when `options.density` is set.
 * Count units convert only to themselves. Anything else throws a
 * {@link UnitError} subclass and does not return a number.
 */
export function convert<To extends UnitId>(
  input: Quantity,
  to: To,
  options?: ConvertOptions,
): Quantity<To> {
  const from = requireUnit(input.unit);
  const target = requireUnit(to);
  assertFiniteAmount(input.amount);
  if (options?.density !== undefined) {
    assertDensity(options.density.mass, options.density.volume);
  }
  if (from.id === target.id) {
    return { amount: input.amount, unit: to };
  }
  if (!from.convertible || !target.convertible) {
    throw new NonConvertibleUnitError(from.id, target.id);
  }
  if (from.dimension === target.dimension) {
    return {
      amount: convertWithin(input.amount, from, target),
      unit: to,
    };
  }
  if (!isVolumeMassPair(from, target)) {
    throw new IncompatibleDimensionError(from.id, target.id);
  }
  if (options?.density === undefined) {
    throw new IncompatibleDimensionError(from.id, target.id);
  }
  return {
    amount: convertWithDensity(input.amount, from, target, options.density),
    unit: to,
  };
}

function convertWithin(
  amount: number,
  from: UnitRecord,
  to: UnitRecord,
): number {
  const fromFactor = requireFactor(from);
  const toFactor = requireFactor(to);
  const base = ratMul(ratFromNumber(amount), fromFactor);
  return ratToNumber(ratDiv(base, toFactor));
}

function convertWithDensity(
  amount: number,
  from: UnitRecord,
  to: UnitRecord,
  value: Density,
): number {
  const gramsPerMilliliter = densityRatio(value);
  if (from.dimension === 'volume' && to.dimension === 'mass') {
    const milliliters = ratMul(ratFromNumber(amount), requireFactor(from));
    const grams = ratMul(milliliters, gramsPerMilliliter);
    const milligrams = ratDiv(grams, GRAMS_PER_MILLIGRAM);
    return ratToNumber(ratDiv(milligrams, requireFactor(to)));
  }
  if (from.dimension === 'mass' && to.dimension === 'volume') {
    const milligrams = ratMul(ratFromNumber(amount), requireFactor(from));
    const grams = ratMul(milligrams, GRAMS_PER_MILLIGRAM);
    const milliliters = ratDiv(grams, gramsPerMilliliter);
    return ratToNumber(ratDiv(milliliters, requireFactor(to)));
  }
  throw new IncompatibleDimensionError(from.id, to.id);
}

function densityRatio(value: Density): Rational {
  const mass = requireUnit(value.mass.unit);
  const volume = requireUnit(value.volume.unit);
  if (mass.dimension !== 'mass' || mass.factor === null) {
    throw new InvalidDensityError(
      `Density mass must be a mass unit, received ${value.mass.unit}.`,
    );
  }
  if (volume.dimension !== 'volume' || volume.factor === null) {
    throw new InvalidDensityError(
      `Density volume must be a volume unit, received ${value.volume.unit}.`,
    );
  }
  const milligrams = ratMul(ratFromNumber(value.mass.amount), mass.factor);
  const grams = ratMul(milligrams, GRAMS_PER_MILLIGRAM);
  const milliliters = ratMul(ratFromNumber(value.volume.amount), volume.factor);
  return ratDiv(grams, milliliters);
}

export function amountInBase(amount: number, unit: UnitRecord): Rational {
  return ratMul(ratFromNumber(amount), requireFactor(unit));
}

export function amountFromBase(base: Rational, unit: UnitRecord): Rational {
  return ratDiv(base, requireFactor(unit));
}

function requireFactor(unit: UnitRecord): Rational {
  if (unit.factor === null) {
    throw new Error(`Unit "${unit.id}" has no conversion factor.`);
  }
  return unit.factor;
}

function isVolumeMassPair(from: UnitRecord, to: UnitRecord): boolean {
  return (
    (from.dimension === 'volume' && to.dimension === 'mass') ||
    (from.dimension === 'mass' && to.dimension === 'volume')
  );
}

function assertDensity(
  mass: Quantity<MassUnitId>,
  volume: Quantity<VolumeUnitId>,
): void {
  if (!isMassUnit(mass.unit)) {
    throw new InvalidDensityError(
      `Density mass must be a mass unit, received ${String(mass.unit)}.`,
    );
  }
  if (!isVolumeUnit(volume.unit)) {
    throw new InvalidDensityError(
      `Density volume must be a volume unit, received ${String(volume.unit)}.`,
    );
  }
  assertPositiveAmount(mass.amount, 'Density mass');
  assertPositiveAmount(volume.amount, 'Density volume');
}

export function assertFiniteAmount(amount: number): void {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) {
    throw new InvalidAmountError(
      `Amount must be a finite number, received ${formatReceived(amount)}.`,
    );
  }
}

function assertPositiveAmount(amount: number, label: string): void {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
    throw new InvalidDensityError(
      `${label} must be a finite number greater than zero, received ${formatReceived(amount)}.`,
    );
  }
}

function formatReceived(value: unknown): string {
  if (typeof value === 'number') {
    return Number.isNaN(value) ? 'NaN' : String(value);
  }
  return typeof value;
}
