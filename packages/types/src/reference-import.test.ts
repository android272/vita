import { describe, expect, it } from 'vitest';
import {
  NUTRITION_IMPORT_SOURCES,
  isNutritionImportSource,
} from './reference-import.js';

describe('NutritionImportSource', () => {
  it('accepts USDA, CNF, and Open Food Facts', () => {
    expect(NUTRITION_IMPORT_SOURCES).toEqual([
      'USDA_FDC',
      'CNF',
      'OPEN_FOOD_FACTS',
    ]);
    expect(isNutritionImportSource('USDA_FDC')).toBe(true);
    expect(isNutritionImportSource('CNF')).toBe(true);
    expect(isNutritionImportSource('OPEN_FOOD_FACTS')).toBe(true);
    expect(isNutritionImportSource('USER')).toBe(false);
  });
});
