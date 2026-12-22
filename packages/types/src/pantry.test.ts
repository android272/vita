import { describe, expect, it } from 'vitest';
import {
  PANTRY_DOMAINS,
  PANTRY_FOOD_DOMAIN,
  isPantryDomain,
  type PantryItemResponse,
} from './pantry.js';

describe('pantry domains', () => {
  it('defaults kitchen stock to food and keeps edible as an alias only', () => {
    expect(PANTRY_FOOD_DOMAIN).toBe('food');
    expect(PANTRY_DOMAINS).toEqual([
      'food',
      'apothecary',
      'cleaning',
      'brewing',
      'supplement',
    ]);
    expect(isPantryDomain('food')).toBe(true);
    expect(isPantryDomain('edible')).toBe(false);
    expect(isPantryDomain('cleaning')).toBe(true);
  });

  it('types an item response without a catalog relation', () => {
    const item: PantryItemResponse = {
      id: 'item-1',
      householdId: 'home',
      locationId: 'fridge',
      locationName: 'Fridge',
      foodId: null,
      name: 'Butter',
      nameKey: 'butter',
      groupKey: 'name:butter',
      quantity: '1',
      unit: 'cup',
      expiresAt: null,
      lowStockThreshold: '2',
      categories: ['food'],
      createdById: null,
      createdAt: '2026-12-22T00:00:00.000Z',
      updatedAt: '2026-12-22T00:00:00.000Z',
    };

    expect(item.categories).toEqual(['food']);
    expect(item.groupKey).toBe('name:butter');
  });
});
