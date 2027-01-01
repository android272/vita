import { describe, expect, it } from 'vitest';
import {
  NUTRITION_DATA_SOURCES,
  isNutritionDataSource,
} from './nutrition-data-sources.js';

describe('NutritionDataSource', () => {
  it('lists USDA, the Canadian Nutrient File, and Open Food Facts', () => {
    expect(NUTRITION_DATA_SOURCES).toEqual([
      'USDA_FDC',
      'CNF',
      'OPEN_FOOD_FACTS',
    ]);
    expect(isNutritionDataSource('USDA_FDC')).toBe(true);
    expect(isNutritionDataSource('CNF')).toBe(true);
    expect(isNutritionDataSource('OPEN_FOOD_FACTS')).toBe(true);
    expect(isNutritionDataSource('USER')).toBe(false);
    expect(isNutritionDataSource('VITA')).toBe(false);
  });
});
