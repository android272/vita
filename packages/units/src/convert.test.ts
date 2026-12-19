import { describe, expect, it } from 'vitest';
import {
  IncompatibleDimensionError,
  InvalidAmountError,
  InvalidDensityError,
  LENGTH_UNIT_IDS,
  MASS_UNIT_IDS,
  NonConvertibleUnitError,
  UnitError,
  UnknownUnitError,
  VOLUME_UNIT_IDS,
  convert,
  density,
  quantity,
  type MassUnitId,
  type UnitId,
  type VolumeUnitId,
} from './index.js';

const ML_PER_GALLON = 3785411784 / 1000000;
const GRAMS_PER_POUND = 45359237 / 100000;

function expectNear(actual: number, expected: number): void {
  const scale = Math.max(1, Math.abs(expected));
  expect(Math.abs(actual - expected)).toBeLessThan(scale * 1e-12);
}

describe('convert within volume', () => {
  it.each(
    VOLUME_UNIT_IDS.flatMap((from) =>
      VOLUME_UNIT_IDS.map((to) => [from, to] as const),
    ),
  )('converts %s to %s and back', (from, to) => {
    const forward = convert(quantity(4, from), to);
    const back = convert(forward, from);
    expect(forward.unit).toBe(to);
    expect(back.unit).toBe(from);
    expectNear(back.amount, 4);
    expect(Number.isFinite(forward.amount)).toBe(true);

    const reverse = convert(quantity(4, to), from);
    const reverseBack = convert(reverse, to);
    expect(reverseBack.unit).toBe(to);
    expectNear(reverseBack.amount, 4);
  });

  it('uses the exact US customary and metric relationships', () => {
    expect(convert(quantity(3, 'tsp'), 'tbsp')).toEqual({
      amount: 1,
      unit: 'tbsp',
    });
    expect(convert(quantity(1, 'tbsp'), 'tsp')).toEqual({
      amount: 3,
      unit: 'tsp',
    });
    expect(convert(quantity(2, 'tbsp'), 'fl oz')).toEqual({
      amount: 1,
      unit: 'fl oz',
    });
    expect(convert(quantity(8, 'fl oz'), 'cup')).toEqual({
      amount: 1,
      unit: 'cup',
    });
    expect(convert(quantity(2, 'cup'), 'pint')).toEqual({
      amount: 1,
      unit: 'pint',
    });
    expect(convert(quantity(2, 'pint'), 'quart')).toEqual({
      amount: 1,
      unit: 'quart',
    });
    expect(convert(quantity(4, 'quart'), 'gallon')).toEqual({
      amount: 1,
      unit: 'gallon',
    });
    expect(convert(quantity(768, 'tsp'), 'gallon')).toEqual({
      amount: 1,
      unit: 'gallon',
    });
    expect(convert(quantity(1000, 'mL'), 'L')).toEqual({
      amount: 1,
      unit: 'L',
    });
    expect(convert(quantity(1, 'L'), 'mL')).toEqual({
      amount: 1000,
      unit: 'mL',
    });
    expect(convert(quantity(1, 'gallon'), 'mL').amount).toBe(ML_PER_GALLON);
    expect(convert(quantity(1, 'tsp'), 'mL').amount).toBe(ML_PER_GALLON / 768);
    expect(convert(quantity(1, 'cup'), 'mL').amount).toBe(ML_PER_GALLON / 16);
    expect(convert(quantity(0, 'cup'), 'mL')).toEqual({
      amount: 0,
      unit: 'mL',
    });
    expect(convert(quantity(-2, 'cup'), 'tbsp').amount).toBe(-32);
  });
});

describe('convert within mass', () => {
  it.each(
    MASS_UNIT_IDS.flatMap((from) =>
      MASS_UNIT_IDS.map((to) => [from, to] as const),
    ),
  )('converts %s to %s and back', (from, to) => {
    const forward = convert(quantity(4, from), to);
    const back = convert(forward, from);
    expect(forward.unit).toBe(to);
    expect(back.unit).toBe(from);
    expectNear(back.amount, 4);

    const reverseBack = convert(convert(quantity(4, to), from), to);
    expect(reverseBack.unit).toBe(to);
    expectNear(reverseBack.amount, 4);
  });

  it('uses the exact metric and avoirdupois relationships', () => {
    expect(convert(quantity(1000, 'mg'), 'g')).toEqual({
      amount: 1,
      unit: 'g',
    });
    expect(convert(quantity(1, 'g'), 'mg')).toEqual({
      amount: 1000,
      unit: 'mg',
    });
    expect(convert(quantity(1000, 'g'), 'kg')).toEqual({
      amount: 1,
      unit: 'kg',
    });
    expect(convert(quantity(1, 'kg'), 'g')).toEqual({
      amount: 1000,
      unit: 'g',
    });
    expect(convert(quantity(1, 'kg'), 'mg')).toEqual({
      amount: 1_000_000,
      unit: 'mg',
    });
    expect(convert(quantity(16, 'oz'), 'lb')).toEqual({
      amount: 1,
      unit: 'lb',
    });
    expect(convert(quantity(1, 'lb'), 'oz')).toEqual({
      amount: 16,
      unit: 'oz',
    });
    expect(convert(quantity(1, 'lb'), 'g').amount).toBe(GRAMS_PER_POUND);
    expect(convert(quantity(1, 'oz'), 'g').amount).toBe(45359237 / 1_600_000);
    expect(convert(quantity(1, 'lb'), 'kg').amount).toBe(
      45359237 / 100_000_000,
    );
  });
});

describe('convert across volume and mass', () => {
  const water = density(quantity(1, 'g'), quantity(1, 'mL'));
  const convertible = [...VOLUME_UNIT_IDS, ...MASS_UNIT_IDS] as const;

  it.each(
    VOLUME_UNIT_IDS.flatMap((volume) =>
      MASS_UNIT_IDS.flatMap((mass) => [
        [volume, mass] as const,
        [mass, volume] as const,
      ]),
    ),
  )('refuses %s to %s without a density', (from, to) => {
    expect(() => convert(quantity(1, from), to)).toThrow(
      IncompatibleDimensionError,
    );
    try {
      convert(quantity(1, from), to);
    } catch (error) {
      expect(error).toBeInstanceOf(UnitError);
      expect(error).toBeInstanceOf(IncompatibleDimensionError);
      expect((error as IncompatibleDimensionError).code).toBe(
        'INCOMPATIBLE_DIMENSION',
      );
      expect((error as Error).message).toMatch(/density/i);
      expect((error as Error).message).toContain(from);
      expect((error as Error).message).toContain(to);
    }
  });

  it.each(
    convertible.flatMap((from) => convertible.map((to) => [from, to] as const)),
  )('round-trips %s to %s when a density is given', (from, to) => {
    const forward = convert(quantity(2, from), to, { density: water });
    const back = convert(forward, from, { density: water });
    expect(forward.unit).toBe(to);
    expect(back.unit).toBe(from);
    expectNear(back.amount, 2);
  });

  it('scales by the given density in either direction', () => {
    expect(convert(quantity(250, 'mL'), 'g', { density: water })).toEqual({
      amount: 250,
      unit: 'g',
    });
    expect(convert(quantity(250, 'g'), 'mL', { density: water })).toEqual({
      amount: 250,
      unit: 'mL',
    });

    const oil = density(quantity(92, 'g'), quantity(100, 'mL'));
    expectNear(
      convert(quantity(1, 'cup'), 'g', { density: oil }).amount,
      (ML_PER_GALLON / 16) * 0.92,
    );
    const grams = convert(quantity(1, 'cup'), 'g', { density: oil });
    expectNear(convert(grams, 'cup', { density: oil }).amount, 1);

    const perCup = density(quantity(120, 'g'), quantity(1, 'cup'));
    expect(convert(quantity(2, 'cup'), 'g', { density: perCup })).toEqual({
      amount: 240,
      unit: 'g',
    });
    expect(convert(quantity(240, 'g'), 'cup', { density: perCup }).amount).toBe(
      2,
    );
  });

  it('does not change a same-dimension conversion when density is also passed', () => {
    const withDensity = convert(quantity(3, 'tsp'), 'tbsp', { density: water });
    expect(withDensity).toEqual(convert(quantity(3, 'tsp'), 'tbsp'));
  });

  it('rejects a density that is not a positive mass per volume', () => {
    expect(() => density(quantity(0, 'g'), quantity(1, 'mL'))).toThrow(
      InvalidDensityError,
    );
    expect(() => density(quantity(-1, 'g'), quantity(1, 'mL'))).toThrow(
      InvalidDensityError,
    );
    expect(() => density(quantity(1, 'g'), quantity(0, 'mL'))).toThrow(
      InvalidDensityError,
    );
    expect(() => quantity(Number.NaN, 'g')).toThrow(InvalidAmountError);
    expect(() =>
      density({ amount: Number.NaN, unit: 'g' }, quantity(1, 'mL')),
    ).toThrow(InvalidDensityError);
    expect(() =>
      density(
        { amount: Number.POSITIVE_INFINITY, unit: 'g' },
        quantity(1, 'mL'),
      ),
    ).toThrow(InvalidDensityError);
    expect(() =>
      convert(quantity(1, 'cup'), 'g', {
        density: {
          mass: { amount: 1, unit: 'cup' as unknown as MassUnitId },
          volume: { amount: 1, unit: 'mL' },
        },
      }),
    ).toThrow(InvalidDensityError);
    expect(() =>
      convert(quantity(1, 'cup'), 'g', {
        density: {
          mass: { amount: 1, unit: 'g' },
          volume: { amount: 1, unit: 'g' as unknown as VolumeUnitId },
        },
      }),
    ).toThrow(InvalidDensityError);
  });
});

describe('convert within length', () => {
  it.each(
    LENGTH_UNIT_IDS.flatMap((from) =>
      LENGTH_UNIT_IDS.map((to) => [from, to] as const),
    ),
  )('converts %s to %s and back', (from, to) => {
    const forward = convert(quantity(4, from), to);
    const back = convert(forward, from);
    expect(forward.unit).toBe(to);
    expect(back.unit).toBe(from);
    expectNear(back.amount, 4);
  });

  it('uses exact millimeter, inch, and foot relationships', () => {
    expect(convert(quantity(1, 'cm'), 'mm')).toEqual({
      amount: 10,
      unit: 'mm',
    });
    expect(convert(quantity(1, 'm'), 'mm')).toEqual({
      amount: 1000,
      unit: 'mm',
    });
    expect(convert(quantity(100, 'cm'), 'm')).toEqual({ amount: 1, unit: 'm' });
    expect(convert(quantity(1, 'in'), 'mm').amount).toBe(127 / 5);
    expect(convert(quantity(1, 'ft'), 'mm').amount).toBe(1524 / 5);
    expect(convert(quantity(1, 'ft'), 'in')).toEqual({
      amount: 12,
      unit: 'in',
    });
    expect(convert(quantity(12, 'in'), 'ft')).toEqual({
      amount: 1,
      unit: 'ft',
    });
    expect(convert(quantity(1, 'in'), 'cm').amount).toBe(127 / 50);
    expect(convert(quantity(1, 'm'), 'ft').amount).toBe(1250 / 381);
  });

  it('does not convert length into volume, mass, or a count', () => {
    expect(() => convert(quantity(1, 'm'), 'L')).toThrow(
      IncompatibleDimensionError,
    );
    expect(() => convert(quantity(1, 'kg'), 'cm')).toThrow(
      IncompatibleDimensionError,
    );
    expect(() => convert(quantity(1, 'in'), 'each')).toThrow(
      NonConvertibleUnitError,
    );
    expect(() =>
      convert(quantity(1, 'ft'), 'mL', {
        density: density(quantity(1, 'g'), quantity(1, 'mL')),
      }),
    ).toThrow(IncompatibleDimensionError);
  });
});

describe('convert count units', () => {
  const counts = ['each', 'pinch', 'dash', 'clove', 'slice'] as const;

  it.each(counts.flatMap((from) => counts.map((to) => [from, to] as const)))(
    'converts %s to %s only when the unit is unchanged',
    (from, to) => {
      if (from === to) {
        expect(convert(quantity(2, from), to)).toEqual({ amount: 2, unit: to });
        return;
      }
      expect(() => convert(quantity(2, from), to)).toThrow(
        NonConvertibleUnitError,
      );
      try {
        convert(quantity(2, from), to);
      } catch (error) {
        expect(error).toBeInstanceOf(NonConvertibleUnitError);
        expect((error as NonConvertibleUnitError).code).toBe('NON_CONVERTIBLE');
        expect((error as Error).message).toMatch(/do not convert/i);
      }
    },
  );

  it.each(
    counts.flatMap((count) =>
      [...VOLUME_UNIT_IDS, ...MASS_UNIT_IDS, ...LENGTH_UNIT_IDS].flatMap(
        (other) => [[count, other] as const, [other, count] as const],
      ),
    ),
  )('refuses %s to %s even when a density is present', (from, to) => {
    const water = density(quantity(1, 'g'), quantity(1, 'mL'));
    expect(() =>
      convert(quantity(1, from as UnitId), to, { density: water }),
    ).toThrow(NonConvertibleUnitError);
  });
});

describe('convert validation', () => {
  it('rejects unknown units and amounts that are not finite', () => {
    expect(() => quantity(1, 'stone' as UnitId)).toThrow(UnknownUnitError);
    expect(() => convert(quantity(1, 'cup'), 'stone' as UnitId)).toThrow(
      UnknownUnitError,
    );
    expect(() => quantity(Number.NaN, 'g')).toThrow(InvalidAmountError);
    expect(() => quantity(Number.POSITIVE_INFINITY, 'g')).toThrow(
      InvalidAmountError,
    );
    expect(() => convert({ amount: Number.NaN, unit: 'g' }, 'kg')).toThrow(
      InvalidAmountError,
    );
    try {
      quantity(Number.NaN, 'g');
    } catch (error) {
      expect(error).toBeInstanceOf(UnitError);
      expect((error as InvalidAmountError).code).toBe('INVALID_AMOUNT');
      expect((error as Error).message).toMatch(/finite/i);
    }
  });
});
