import { describe, expect, it } from 'vitest';
import {
  compareNutrientDisplay,
  isCoreNutrientCode,
  isCoreWarningNutrient,
  isNutrientDisplayTier,
  readNutrientDisplayMetadata,
} from './nutrient.js';

describe('nutrient display metadata', () => {
  it('treats calories and protein as core warning nutrients', () => {
    expect(isNutrientDisplayTier('core')).toBe(true);
    expect(isCoreNutrientCode('calories')).toBe(true);
    expect(isCoreNutrientCode('PROCNT')).toBe(true);
    expect(isCoreWarningNutrient('sucrose', 'detailed')).toBe(false);
    expect(isCoreWarningNutrient('vitamin_c', 'vitamin_mineral')).toBe(false);
    expect(isCoreWarningNutrient('210')).toBe(false);
    expect(isCoreWarningNutrient('HOUSE_BLEND')).toBe(true);
  });

  it('sorts by displayOrder, then name, then code', () => {
    const rows = [
      { code: 'protein', name: 'Protein', displayOrder: 60 },
      { code: 'calories', name: 'Calories', displayOrder: 10 },
      { code: 'sodium', name: 'Sodium', displayOrder: 40 },
    ];
    expect(
      [...rows].sort(compareNutrientDisplay).map((row) => row.code),
    ).toEqual(['calories', 'sodium', 'protein']);
  });

  it('fills missing snapshot metadata with detailed defaults', () => {
    expect(readNutrientDisplayMetadata({})).toEqual({
      displayTier: 'detailed',
      parentCode: null,
      displayOrder: 100000,
    });
    expect(
      readNutrientDisplayMetadata({
        displayTier: 'core',
        parentCode: 'total_fat',
        displayOrder: 21,
      }),
    ).toEqual({
      displayTier: 'core',
      parentCode: 'total_fat',
      displayOrder: 21,
    });
  });
});
