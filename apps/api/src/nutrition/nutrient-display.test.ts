import { describe, expect, it } from 'vitest';
import {
  nutrientDisplayMetadata,
  nutrientWarningTier,
  presentNutrientCode,
  sortNutrientTotals,
} from './nutrient-display.js';

describe('nutrient display metadata', () => {
  it('returns canonical display fields and warning tiers', () => {
    expect(nutrientDisplayMetadata('calories')).toEqual({
      displayTier: 'core',
      parentCode: null,
      displayOrder: 10,
    });
    expect(nutrientDisplayMetadata('sucrose')).toEqual({
      displayTier: 'detailed',
      parentCode: 'total_sugars',
      displayOrder: 1110,
    });
    expect(nutrientWarningTier('sucrose')).toBe('detailed');
    expect(nutrientWarningTier('HOUSE_BLEND')).toBe('core');
    expect(presentNutrientCode('CALORIES')).toBe('calories');
  });

  it('sorts totals by displayOrder, then name', () => {
    expect(
      sortNutrientTotals([
        {
          code: 'protein',
          name: 'Protein',
          displayOrder: 60,
        },
        {
          code: 'calories',
          name: 'Calories',
          displayOrder: 10,
        },
      ]).map((row) => row.code),
    ).toEqual(['calories', 'protein']);
  });
});
