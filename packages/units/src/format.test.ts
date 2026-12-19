import { describe, expect, it } from 'vitest';
import {
  InvalidAmountError,
  UnknownUnitError,
  formatAmount,
  formatQuantity,
  quantity,
} from './index.js';

describe('formatAmount', () => {
  it('rounds half away from zero and drops trailing zeros', () => {
    expect(formatAmount(1.5)).toBe('1.5');
    expect(formatAmount(1)).toBe('1');
    expect(formatAmount(0)).toBe('0');
    expect(formatAmount(-0)).toBe('0');
    expect(formatAmount(1.25, 1)).toBe('1.3');
    expect(formatAmount(-1.25, 1)).toBe('-1.3');
    expect(formatAmount(1.25, 2)).toBe('1.25');
    expect(formatAmount(1.2, 0)).toBe('1');
    expect(formatAmount(1.5, 0)).toBe('2');
    expect(formatAmount(-1.5, 0)).toBe('-2');
    expect(formatAmount(0.0004, 3)).toBe('0');
    expect(formatAmount(1.0049, 3)).toBe('1.005');
  });

  it('rejects a non-finite amount and a bad digit count', () => {
    expect(() => formatAmount(Number.NaN)).toThrow(InvalidAmountError);
    expect(() => formatAmount(1, -1)).toThrow(InvalidAmountError);
    expect(() => formatAmount(1, 1.5)).toThrow(InvalidAmountError);
    expect(() => formatAmount(1, 13)).toThrow(InvalidAmountError);
  });
});

describe('formatQuantity', () => {
  it('formats symbols and singular or plural names', () => {
    expect(formatQuantity(quantity(1.5, 'L'))).toBe('1.5 L');
    expect(formatQuantity(quantity(1, 'tbsp'))).toBe('1 tbsp');
    expect(formatQuantity(quantity(2, 'fl oz'))).toBe('2 fl oz');
    expect(formatQuantity(quantity(1, 'cup'), { style: 'name' })).toBe('1 cup');
    expect(formatQuantity(quantity(2, 'cup'), { style: 'name' })).toBe(
      '2 cups',
    );
    expect(formatQuantity(quantity(1.5, 'cup'), { style: 'name' })).toBe(
      '1.5 cups',
    );
    expect(formatQuantity(quantity(0.5, 'tsp'), { style: 'name' })).toBe(
      '0.5 teaspoons',
    );
    expect(formatQuantity(quantity(2, 'clove'), { style: 'name' })).toBe(
      '2 cloves',
    );
    expect(formatQuantity(quantity(2, 'dash'), { style: 'name' })).toBe(
      '2 dashes',
    );
    expect(formatQuantity(quantity(-1, 'lb'), { style: 'name' })).toBe(
      '-1 pound',
    );
    expect(formatQuantity(quantity(1, 'ft'), { style: 'name' })).toBe('1 foot');
    expect(formatQuantity(quantity(2, 'ft'), { style: 'name' })).toBe('2 feet');
    expect(formatQuantity(quantity(1, 'in'), { style: 'name' })).toBe('1 inch');
    expect(formatQuantity(quantity(6, 'in'), { style: 'name' })).toBe(
      '6 inches',
    );
    expect(formatQuantity(quantity(1, 'm'), { style: 'name' })).toBe('1 meter');
    expect(formatQuantity(quantity(2, 'cm'), { style: 'name' })).toBe(
      '2 centimeters',
    );
    expect(formatQuantity(quantity(1, 'mm'))).toBe('1 mm');
  });

  it('rejects an unknown unit', () => {
    expect(() => formatQuantity({ amount: 1, unit: 'stone' as 'g' })).toThrow(
      UnknownUnitError,
    );
  });
});
