import { describe, expect, it } from 'vitest';
import {
  InvalidAmountError,
  InvalidUnitSystemError,
  convert,
  displayQuantity,
  quantity,
} from './index.js';

describe('displayQuantity', () => {
  it('promotes 1500 mL to 1.5 L and 3 tsp to 1 tbsp', () => {
    expect(displayQuantity(quantity(1500, 'mL'), 'METRIC')).toEqual({
      amount: 1.5,
      unit: 'L',
    });
    expect(displayQuantity(quantity(3, 'tsp'), 'IMPERIAL')).toEqual({
      amount: 1,
      unit: 'tbsp',
    });
  });

  it('keeps a quantity in the smallest unit until it reaches 1 of a larger unit', () => {
    expect(displayQuantity(quantity(250, 'mL'), 'METRIC')).toEqual({
      amount: 250,
      unit: 'mL',
    });
    expect(displayQuantity(quantity(999, 'mL'), 'METRIC')).toEqual({
      amount: 999,
      unit: 'mL',
    });
    expect(displayQuantity(quantity(1000, 'mL'), 'METRIC')).toEqual({
      amount: 1,
      unit: 'L',
    });
    expect(displayQuantity(quantity(1.5, 'tsp'), 'IMPERIAL')).toEqual({
      amount: 1.5,
      unit: 'tsp',
    });
    expect(displayQuantity(quantity(0.5, 'tsp'), 'IMPERIAL')).toEqual({
      amount: 0.5,
      unit: 'tsp',
    });
    expect(displayQuantity(quantity(2, 'tbsp'), 'IMPERIAL')).toEqual({
      amount: 1,
      unit: 'fl oz',
    });
    expect(displayQuantity(quantity(16, 'cup'), 'IMPERIAL')).toEqual({
      amount: 1,
      unit: 'gallon',
    });
    expect(displayQuantity(quantity(1500, 'g'), 'METRIC')).toEqual({
      amount: 1.5,
      unit: 'kg',
    });
    expect(displayQuantity(quantity(500, 'mg'), 'METRIC')).toEqual({
      amount: 500,
      unit: 'mg',
    });
    expect(displayQuantity(quantity(0.5, 'g'), 'METRIC')).toEqual({
      amount: 500,
      unit: 'mg',
    });
    expect(displayQuantity(quantity(16, 'oz'), 'IMPERIAL')).toEqual({
      amount: 1,
      unit: 'lb',
    });
    expect(displayQuantity(quantity(8, 'oz'), 'IMPERIAL')).toEqual({
      amount: 8,
      unit: 'oz',
    });
    expect(displayQuantity(quantity(0, 'gallon'), 'METRIC')).toEqual({
      amount: 0,
      unit: 'mL',
    });
    expect(displayQuantity(quantity(-1500, 'mL'), 'METRIC')).toEqual({
      amount: -1.5,
      unit: 'L',
    });
  });

  it('converts into the requested system before choosing a unit', () => {
    const oneCup = displayQuantity(quantity(1, 'cup'), 'METRIC');
    expect(oneCup.unit).toBe('mL');
    expect(oneCup.amount).toBe(3785411784 / 16_000_000);

    const oneLiter = displayQuantity(quantity(1, 'L'), 'IMPERIAL');
    expect(oneLiter.unit).toBe('quart');
    expect(oneLiter.amount).toBe(4_000_000_000 / 3_785_411_784);

    const threeTsp = displayQuantity(quantity(3, 'tsp'), 'METRIC');
    expect(threeTsp.unit).toBe('mL');
    expect(threeTsp.amount).toBe(11_356_235_352 / 768_000_000);

    const onePound = displayQuantity(quantity(1, 'lb'), 'METRIC');
    expect(onePound.unit).toBe('g');
    expect(onePound.amount).toBe(45359237 / 100_000);
  });

  it('scales length in millimeters and inches, and keeps body weight in kg or lb', () => {
    expect(displayQuantity(quantity(1000, 'mm'), 'METRIC')).toEqual({
      amount: 1,
      unit: 'm',
    });
    expect(displayQuantity(quantity(10, 'mm'), 'METRIC')).toEqual({
      amount: 1,
      unit: 'cm',
    });
    expect(displayQuantity(quantity(9, 'mm'), 'METRIC')).toEqual({
      amount: 9,
      unit: 'mm',
    });
    expect(displayQuantity(quantity(12, 'in'), 'IMPERIAL')).toEqual({
      amount: 1,
      unit: 'ft',
    });
    expect(displayQuantity(quantity(11, 'in'), 'IMPERIAL')).toEqual({
      amount: 11,
      unit: 'in',
    });
    expect(displayQuantity(quantity(0.5, 'in'), 'IMPERIAL')).toEqual({
      amount: 0.5,
      unit: 'in',
    });

    const oneFoot = displayQuantity(quantity(1, 'ft'), 'METRIC');
    expect(oneFoot.unit).toBe('cm');
    expect(oneFoot.amount).toBe(762 / 25);

    const oneMeter = displayQuantity(quantity(1, 'm'), 'IMPERIAL');
    expect(oneMeter.unit).toBe('ft');
    expect(oneMeter.amount).toBe(1250 / 381);

    const oneInch = displayQuantity(quantity(1, 'in'), 'METRIC');
    expect(oneInch.unit).toBe('cm');
    expect(oneInch.amount).toBe(127 / 50);

    expect(displayQuantity(quantity(150, 'lb'), 'IMPERIAL')).toEqual({
      amount: 150,
      unit: 'lb',
    });
    expect(displayQuantity(quantity(68, 'kg'), 'METRIC')).toEqual({
      amount: 68,
      unit: 'kg',
    });
    expect(displayQuantity(quantity(150, 'lb'), 'METRIC')).toEqual(
      convert(quantity(150, 'lb'), 'kg'),
    );
    expect(displayQuantity(quantity(70, 'kg'), 'IMPERIAL')).toEqual(
      convert(quantity(70, 'kg'), 'lb'),
    );
    expect(displayQuantity(quantity(200, 'g'), 'METRIC')).toEqual({
      amount: 200,
      unit: 'g',
    });
    expect(displayQuantity(quantity(8, 'oz'), 'IMPERIAL')).toEqual({
      amount: 8,
      unit: 'oz',
    });
  });

  it('leaves count units unchanged in either system', () => {
    for (const system of ['IMPERIAL', 'METRIC'] as const) {
      expect(displayQuantity(quantity(2, 'clove'), system)).toEqual({
        amount: 2,
        unit: 'clove',
      });
      expect(displayQuantity(quantity(1, 'pinch'), system)).toEqual({
        amount: 1,
        unit: 'pinch',
      });
      expect(displayQuantity(quantity(4, 'each'), system)).toEqual({
        amount: 4,
        unit: 'each',
      });
    }
  });

  it('rejects an unknown system and a non-finite amount', () => {
    expect(() =>
      displayQuantity(quantity(1, 'cup'), 'imperial' as 'IMPERIAL'),
    ).toThrow(InvalidUnitSystemError);
    expect(() =>
      displayQuantity({ amount: Number.NaN, unit: 'mL' }, 'METRIC'),
    ).toThrow(InvalidAmountError);
    try {
      displayQuantity(quantity(1, 'cup'), 'imperial' as 'IMPERIAL');
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidUnitSystemError);
      expect((error as InvalidUnitSystemError).code).toBe(
        'INVALID_UNIT_SYSTEM',
      );
      expect((error as Error).message).toMatch(/IMPERIAL or METRIC/);
    }
  });
});
