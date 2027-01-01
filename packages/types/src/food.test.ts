import { describe, expect, it } from 'vitest';
import {
  FOOD_SOURCES,
  isFoodRecordSource,
  isFoodSource,
  type FoodRecord,
} from './food.js';

describe('FoodRecord', () => {
  it('keeps category free-form and allows a food with no nutrition', () => {
    expect(FOOD_SOURCES).toEqual([
      'USDA_FDC',
      'CNF',
      'OPEN_FOOD_FACTS',
      'VITA',
      'USER',
    ]);
    expect(isFoodSource('USER')).toBe(true);
    expect(isFoodSource('CNF')).toBe(true);
    expect(isFoodSource('OPEN_FOOD_FACTS')).toBe(true);
    expect(isFoodSource('edible')).toBe(false);
    expect(isFoodSource('LINKED')).toBe(false);
    expect(isFoodRecordSource('LINKED')).toBe(true);

    const vinegar: FoodRecord = {
      id: '00000000-0000-4000-8000-000000000010',
      householdId: '00000000-0000-4000-8000-000000000011',
      name: 'Household vinegar',
      description: null,
      source: 'USER',
      sourceId: '00000000-0000-4000-8000-000000000012',
      category: 'cleaning supplies',
      brand: null,
      createdById: '00000000-0000-4000-8000-000000000013',
      nutrients: [],
      portions: [],
      createdAt: '2026-12-21T00:00:00.000Z',
      updatedAt: '2026-12-21T00:00:00.000Z',
    };

    expect(vinegar.category).toBe('cleaning supplies');
    expect(vinegar.nutrients).toEqual([]);
    expect('edible' in vinegar).toBe(false);
  });
});
