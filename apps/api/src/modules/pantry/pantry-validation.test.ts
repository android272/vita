import { describe, expect, it } from 'vitest';
import {
  itemMatchesCategory,
  parseCategoryQuery,
} from './pantry-categories.js';
import { PantryInputError } from './pantry.error.js';
import { pantryGroupKey, pantryNameKey } from './pantry.js';
import {
  readConsume,
  readItemDraft,
  readItemQuery,
} from './pantry-validation.js';

describe('pantry validation', () => {
  it('normalizes names and groups free text separately from a food id', () => {
    expect(pantryNameKey('  Salted   Butter ')).toBe('salted butter');
    expect(pantryGroupKey(null, 'butter')).toBe('name:butter');
    expect(pantryGroupKey('food-1', 'butter')).toBe('food:food-1');
  });

  it('defaults categories to food and accepts the edible alias', () => {
    const draft = readItemDraft({
      name: 'Soap',
      quantity: '1',
      unit: 'each',
      locationId: '11111111-1111-4111-8111-111111111111',
      categories: ['edible', 'cleaning'],
    });

    expect(draft.categories).toEqual(['food', 'cleaning']);
    expect(draft.unit).toBe('each');
    expect(parseCategoryQuery(null)).toEqual({
      kind: 'domains',
      domains: ['food'],
    });
    expect(parseCategoryQuery('all')).toEqual({ kind: 'all' });
    expect(
      itemMatchesCategory(['cleaning'], {
        kind: 'domains',
        domains: ['food'],
      }),
    ).toBe(false);
    expect(
      itemMatchesCategory(['cleaning'], parseCategoryQuery('cleaning')),
    ).toBe(true);
  });

  it('rejects an unknown unit, a negative quantity, and a duplicated domain', () => {
    expect(() => readConsume({ quantity: '1', unit: 'bushel' })).toThrow(
      PantryInputError,
    );
    expect(() => readConsume({ quantity: '-1', unit: 'cup' })).toThrow(
      'Quantity cannot be negative.',
    );
    expect(() =>
      readItemDraft({
        name: 'Soap',
        quantity: '1',
        unit: 'each',
        locationId: '11111111-1111-4111-8111-111111111111',
        categories: ['food', 'edible'],
      }),
    ).toThrow('Category "food" is duplicated.');
  });

  it('reads the low-stock and expiring filters', () => {
    const filter = readItemQuery({
      lowStock: 'true',
      expiringWithinDays: '7',
      category: 'edible',
    });

    expect(filter).toEqual({
      category: { kind: 'domains', domains: ['food'] },
      locationId: null,
      expiringWithinDays: 7,
      lowStock: true,
    });
  });
});
