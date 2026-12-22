import { describe, expect, it } from 'vitest';
import { lowStockItemIds, rollUp } from './pantry-rollup.js';
import type { PantryStockLine } from './pantry.js';

describe('pantry roll-up', () => {
  it('sums compatible units and flags low stock at the threshold', () => {
    const lines = [
      line({
        itemId: 'fridge',
        locationName: 'Fridge',
        locationSortOrder: 1,
        quantity: '1',
        unit: 'cup',
        lowStockThreshold: '2',
      }),
      line({
        itemId: 'freezer',
        locationId: 'freezer',
        locationName: 'Freezer',
        locationSortOrder: 2,
        quantity: '8',
        unit: 'fl oz',
      }),
    ];

    const [rollup] = rollUp(lines);

    expect(rollup).toMatchObject({
      groupKey: 'name:butter',
      compatible: true,
      totalQuantity: '2',
      unit: 'cup',
      lowStock: true,
    });
    expect(
      rollup?.locations.map((location) => location.quantityInTotalUnit),
    ).toEqual(['1', '1']);
    expect([...lowStockItemIds(lines, rollUp(lines))]).toEqual([
      'fridge',
      'freezer',
    ]);
  });

  it('does not mark a household low when the combined stock is above the threshold', () => {
    const lines = [
      line({
        itemId: 'fridge',
        quantity: '0.25',
        lowStockThreshold: '1',
        locationSortOrder: 0,
      }),
      line({
        itemId: 'freezer',
        locationId: 'freezer',
        locationName: 'Freezer',
        locationSortOrder: 1,
        quantity: '5',
      }),
    ];
    const rollups = rollUp(lines);

    expect(rollups[0]).toMatchObject({
      totalQuantity: '5.25',
      lowStock: false,
    });
    expect(lowStockItemIds(lines, rollups).size).toBe(0);
  });

  it('uses the higher threshold when locations disagree', () => {
    const lines = [
      line({
        itemId: 'a',
        quantity: '1',
        lowStockThreshold: '1',
        locationSortOrder: 0,
      }),
      line({
        itemId: 'b',
        locationId: 'b-loc',
        quantity: '1',
        lowStockThreshold: '3',
        locationSortOrder: 1,
      }),
    ];

    expect(rollUp(lines)[0]?.lowStock).toBe(true);
  });

  it('reports incompatible units instead of inventing a total', () => {
    const lines = [
      line({
        itemId: 'counted',
        quantity: '1',
        unit: 'each',
        lowStockThreshold: '2',
        locationSortOrder: 0,
      }),
      line({
        itemId: 'poured',
        locationId: 'poured',
        locationName: 'Freezer',
        quantity: '1',
        unit: 'cup',
        locationSortOrder: 1,
      }),
    ];
    const rollups = rollUp(lines);

    expect(rollups[0]).toMatchObject({
      compatible: false,
      totalQuantity: null,
      unit: null,
      lowStock: null,
    });
    expect([...lowStockItemIds(lines, rollups)]).toEqual(['counted']);
  });

  it('keeps a catalog item separate from free text with the same name', () => {
    const rollups = rollUp([
      line({ itemId: 'linked', foodId: 'food-1', name: 'Butter' }),
      line({
        itemId: 'text',
        locationId: 'other',
        locationSortOrder: 1,
        foodId: null,
        name: 'Butter',
      }),
    ]);

    expect(rollups.map((rollup) => rollup.groupKey).sort()).toEqual([
      'food:food-1',
      'name:butter',
    ]);
  });
});

function line(
  overrides: Partial<PantryStockLine> & { itemId: string },
): PantryStockLine {
  return {
    locationId: 'fridge',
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
