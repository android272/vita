import { describe, expect, it } from 'vitest';
import {
  compatibleStockInLocation,
  matchingStock,
  resolveRestockLocationId,
  unitsCompatible,
} from './pantry-restock.js';
import type { PantryItemRecord, PantryLocationRecord } from './pantry.js';

const pantry = location('loc-pantry', 'Pantry', 0);
const fridge = location('loc-fridge', 'Fridge', 1);

describe('resolveRestockLocationId', () => {
  it('uses the shopper selection when that location belongs to the household', () => {
    expect(
      resolveRestockLocationId({
        selectedLocationId: fridge.id,
        locations: [pantry, fridge],
        matchingItems: [item('flour', pantry.id, '2026-12-01T00:00:00.000Z')],
      }),
    ).toBe(fridge.id);
  });

  it('falls back to the most recently used matching location', () => {
    expect(
      resolveRestockLocationId({
        selectedLocationId: 'missing',
        locations: [pantry, fridge],
        matchingItems: [
          item('flour', pantry.id, '2026-12-01T00:00:00.000Z'),
          item('flour', fridge.id, '2026-12-20T00:00:00.000Z'),
        ],
      }),
    ).toBe(fridge.id);
  });

  it('uses the default location when nothing matches', () => {
    expect(
      resolveRestockLocationId({
        selectedLocationId: null,
        locations: [fridge, pantry],
        matchingItems: [],
      }),
    ).toBe(pantry.id);
  });
});

describe('compatible stock', () => {
  it('matches foodId before free-text name and converts compatible units', () => {
    const rows = [
      item('Oats', pantry.id, '2026-12-01T00:00:00.000Z', {
        foodId: 'food-1',
        unit: 'kg',
      }),
      item('Oats', fridge.id, '2026-12-02T00:00:00.000Z', { unit: 'g' }),
    ];
    expect(matchingStock(rows, 'food-1', 'Oats').map((row) => row.id)).toEqual([
      'Oats-loc-pantry',
    ]);
    expect(unitsCompatible('g', 'kg')).toBe(true);
    expect(unitsCompatible('tbsp', 'cup')).toBe(true);
    expect(unitsCompatible('g', 'cup')).toBe(false);
    expect(
      compatibleStockInLocation(
        matchingStock(rows, 'food-1', 'Oats'),
        pantry.id,
        'g',
      )?.unit,
    ).toBe('kg');
  });
});

function location(
  id: string,
  name: string,
  sortOrder: number,
): PantryLocationRecord {
  return {
    id,
    householdId: 'home',
    name,
    sortOrder,
    parentId: null,
    createdById: null,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
  };
}

function item(
  name: string,
  locationId: string,
  updatedAt: string,
  extras: { foodId?: string | null; unit?: string } = {},
): PantryItemRecord {
  return {
    id: `${name}-${locationId}`,
    householdId: 'home',
    locationId,
    locationName: locationId,
    locationSortOrder: 0,
    foodId: extras.foodId ?? null,
    name,
    nameKey: name.toLowerCase(),
    groupKey: extras.foodId ? `food:${extras.foodId}` : `name:${name}`,
    quantity: '1',
    unit: extras.unit ?? 'each',
    expiresAt: null,
    lowStockThreshold: null,
    categories: ['food'],
    createdById: null,
    ownershipScope: 'HOUSEHOLD',
    visibility: 'HOUSEHOLD',
    privacyControllerUserId: null,
    sensitivity: 'STANDARD',
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    updatedAt: new Date(updatedAt),
  };
}
