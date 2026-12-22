import { describe, expect, it } from 'vitest';
import { shoppingNameKey } from './shopping.js';
import {
  preferenceWrites,
  resolveLearnedStore,
} from './shopping-store-preference.js';

describe('shoppingNameKey', () => {
  it('matches names after trim, case, and collapsed space', () => {
    expect(shoppingNameKey('  Olive   Oil ')).toBe('olive oil');
    expect(shoppingNameKey('olive oil')).toBe('olive oil');
  });
});

describe('resolveLearnedStore', () => {
  const preferences = [
    { kind: 'FOOD' as const, matchKey: 'food-1', store: 'Costco' },
    { kind: 'NAME' as const, matchKey: 'olive oil', store: 'Grocery Store' },
    { kind: 'CATEGORY' as const, matchKey: 'oil', store: 'Market' },
  ];

  it('prefers a foodId store over name and category', () => {
    expect(
      resolveLearnedStore(
        { foodId: 'food-1', nameKey: 'olive oil', category: 'oil' },
        preferences,
      ),
    ).toBe('Costco');
  });

  it('uses a normalized name when no foodId preference exists', () => {
    expect(
      resolveLearnedStore(
        {
          foodId: null,
          nameKey: shoppingNameKey('Olive Oil'),
          category: 'oil',
        },
        preferences,
      ),
    ).toBe('Grocery Store');
  });

  it('falls back to the category store', () => {
    expect(
      resolveLearnedStore(
        { foodId: null, nameKey: 'canola oil', category: 'Oil' },
        preferences,
      ),
    ).toBe('Market');
  });

  it('returns null when nothing has been learned', () => {
    expect(
      resolveLearnedStore(
        { foodId: null, nameKey: 'salt', category: null },
        preferences,
      ),
    ).toBeNull();
  });
});

describe('preferenceWrites', () => {
  it('records food, name, and category stores from one assignment', () => {
    expect(
      preferenceWrites({
        foodId: 'food-1',
        nameKey: 'olive oil',
        category: 'Oil',
        store: 'Costco',
      }),
    ).toEqual([
      { kind: 'FOOD', matchKey: 'food-1', store: 'Costco' },
      { kind: 'NAME', matchKey: 'olive oil', store: 'Costco' },
      { kind: 'CATEGORY', matchKey: 'oil', store: 'Costco' },
    ]);
  });
});
