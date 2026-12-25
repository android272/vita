import { describe, expect, it } from 'vitest';
import {
  PANTRY_BELOW_ZERO_MESSAGE,
  PantryQuantityError,
  PantryUnitError,
} from './pantry.error.js';
import { planConsumption } from './pantry-consumption.js';
import {
  convertQuantity,
  scaleQuantity,
  subtractDecimal,
} from './pantry-quantity.js';
import type { PantryStockLine } from './pantry.js';

describe('pantry quantities', () => {
  it('converts compatible kitchen units and rejects counts', () => {
    expect(convertQuantity('1', 'cup', 'tbsp')).toBe('16');
    expect(convertQuantity('16', 'tbsp', 'cup')).toBe('1');
    expect(convertQuantity('8', 'fl oz', 'cup')).toBe('1');
    expect(convertQuantity('1', 'lb', 'oz')).toBe('16');
    expect(convertQuantity('1.500000', 'cup', 'cup')).toBe('1.5');
    expect(() => convertQuantity('1', 'cup', 'each')).toThrow(PantryUnitError);
  });

  it('scales a quantity by cooked servings over recipe servings', () => {
    expect(scaleQuantity('2', '2', '4')).toBe('1');
    expect(scaleQuantity('1', '3', '2')).toBe('1.5');
  });

  it('refuses a subtraction that would go below zero', () => {
    expect(subtractDecimal('2', '0.5')).toBe('1.5');
    expect(() => subtractDecimal('1', '1.000001')).toThrow(
      PANTRY_BELOW_ZERO_MESSAGE,
    );
  });

  it('draws across locations in sort order and reports both units', () => {
    const draws = planConsumption(
      [
        line({
          itemId: 'freezer',
          locationId: 'freezer-id',
          locationName: 'Freezer',
          locationSortOrder: 2,
          quantity: '1',
        }),
        line({
          itemId: 'fridge',
          locationId: 'fridge-id',
          locationName: 'Fridge',
          locationSortOrder: 1,
          quantity: '1',
        }),
      ],
      { quantity: '12', unit: 'fl oz' },
    );

    expect(draws).toEqual([
      {
        itemId: 'fridge',
        locationId: 'fridge-id',
        locationName: 'Fridge',
        quantity: '1',
        unit: 'cup',
        requestedQuantity: '8',
        requestedUnit: 'fl oz',
      },
      {
        itemId: 'freezer',
        locationId: 'freezer-id',
        locationName: 'Freezer',
        quantity: '0.5',
        unit: 'cup',
        requestedQuantity: '4',
        requestedUnit: 'fl oz',
      },
    ]);
  });

  it('rejects an incompatible unit and a request larger than the stock', () => {
    const stock = [line({ itemId: 'butter', quantity: '2', unit: 'cup' })];

    expect(() =>
      planConsumption(stock, { quantity: '3', unit: 'cup' }),
    ).toThrow(PantryQuantityError);
    expect(() =>
      planConsumption([line({ itemId: 'eggs', quantity: '4', unit: 'each' })], {
        quantity: '1',
        unit: 'cup',
      }),
    ).toThrow(
      'Cannot consume cup from Fridge because that stock is stored in each, which is not a compatible unit.',
    );
  });
});

function line(
  overrides: Partial<PantryStockLine> & { itemId: string },
): PantryStockLine {
  return {
    locationId: overrides.itemId,
    locationName: 'Fridge',
    locationSortOrder: 0,
    quantity: '1',
    unit: 'cup',
    expiresAt: null,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    lowStockThreshold: null,
    foodId: null,
    name: 'Butter',
    nameKey: 'butter',
    categories: ['food'],
    ...overrides,
  };
}
