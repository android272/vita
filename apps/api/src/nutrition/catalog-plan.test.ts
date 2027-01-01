import { describe, expect, it } from 'vitest';
import {
  CATALOG_IMPORT_FOOD_SOURCES,
  isCatalogImportFoodSource,
} from './catalog-plan.js';

describe('catalog import food sources', () => {
  it('names the imported sources a catalog write may use', () => {
    expect(CATALOG_IMPORT_FOOD_SOURCES).toEqual([
      'USDA_FDC',
      'CNF',
      'OPEN_FOOD_FACTS',
    ]);
    expect(isCatalogImportFoodSource('CNF')).toBe(true);
    expect(isCatalogImportFoodSource('USER')).toBe(false);
    expect(isCatalogImportFoodSource('VITA')).toBe(false);
  });
});
