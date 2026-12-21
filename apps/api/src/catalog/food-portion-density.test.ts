import { describe, expect, it } from 'vitest';
import { portionMassGrams } from './food-portion-density.js';

describe('portion density', () => {
  it('converts volume to mass from the portion and does not assume water', () => {
    const honey = {
      gramWeight: '100',
      volumeAmount: '100',
      volumeUnit: 'mL' as const,
    };

    expect(portionMassGrams(honey, 250, 'mL')).toBe(250);
    expect(portionMassGrams(honey, 1, 'cup')).toBeCloseTo(236.5882365, 4);
  });

  it('uses a heavier density when the portion says so', () => {
    const syrup = {
      gramWeight: '140',
      volumeAmount: '100',
      volumeUnit: 'mL' as const,
    };

    expect(portionMassGrams(syrup, 50, 'mL')).toBe(70);
  });
});
