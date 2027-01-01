import { describe, expect, it } from 'vitest';
import {
  CATALOG_CHILD_ROW_GROUP,
  USDA_CATALOG_FOOD_GROUP,
  USDA_PURGE_BATCH,
  USDA_WRITE_PARAM_BUDGET,
  usdaCatalogFoodGroups,
  usdaWriteChunkSize,
} from './nutrition-write.js';
import type { PlannedFood } from './usda-plan.js';

describe('USDA write batches', () => {
  it('keeps each insert under the PostgreSQL bind-parameter budget', () => {
    for (const columns of [3, 4, 6, 8, 12, 13, 21]) {
      const size = usdaWriteChunkSize(columns);
      expect(size).toBeGreaterThan(500);
      expect(size * columns).toBeLessThanOrEqual(USDA_WRITE_PARAM_BUDGET);
      expect(size * columns).toBeLessThan(65_535);
    }
  });

  it('purges staging in bounded batches', () => {
    expect(USDA_PURGE_BATCH).toBeGreaterThan(500);
    expect(USDA_PURGE_BATCH).toBeLessThan(65_535);
  });

  it('writes catalog foods in bounded groups', () => {
    expect(USDA_CATALOG_FOOD_GROUP).toBeGreaterThan(1);
    expect(USDA_CATALOG_FOOD_GROUP).toBeLessThan(usdaWriteChunkSize(8));
    expect(usdaWriteChunkSize(5)).toBeGreaterThan(USDA_CATALOG_FOOD_GROUP);
    const foods = Array.from(
      { length: USDA_CATALOG_FOOD_GROUP + 1 },
      (_, index) => plannedFood(String(index + 1)),
    );
    const groups = usdaCatalogFoodGroups(foods);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toHaveLength(USDA_CATALOG_FOOD_GROUP);
    expect(groups[1]).toHaveLength(1);
    expect(groups.flat().map((food) => food.sourceId)).toEqual(
      foods.map((food) => food.sourceId),
    );
  });

  it('splits catalog groups by child rows without splitting a food', () => {
    const foods = [
      plannedFood('1', CATALOG_CHILD_ROW_GROUP),
      plannedFood('2', 1),
    ];
    const groups = usdaCatalogFoodGroups(foods);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.map((food) => food.sourceId)).toEqual(['1']);
    expect(groups[1]?.map((food) => food.sourceId)).toEqual(['2']);
  });
});

function plannedFood(sourceId: string, nutrientCount = 0): PlannedFood {
  return {
    sourceId,
    name: `Food ${sourceId}`,
    category: null,
    brand: null,
    nutrients: Array.from({ length: nutrientCount }, (_, index) => ({
      code: `n${index}`,
      amountPer100g: '1',
    })),
    portions: [],
  };
}
