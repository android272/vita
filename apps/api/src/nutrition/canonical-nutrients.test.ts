import { describe, expect, it } from 'vitest';
import {
  caloriePreference,
  canonicalNutrientByCode,
  canonicalNutrientByUsdaNbr,
  isCalorieUsdaNbr,
  normalizeNutrientUnit,
} from './canonical-nutrients.js';

describe('canonical nutrient taxonomy', () => {
  it('maps USDA kilocalorie energy numbers onto one calories nutrient', () => {
    expect(canonicalNutrientByUsdaNbr('208')?.code).toBe('calories');
    expect(canonicalNutrientByUsdaNbr('957')?.code).toBe('calories');
    expect(canonicalNutrientByUsdaNbr('958')?.code).toBe('calories');
    expect(canonicalNutrientByCode('calories')).toMatchObject({
      name: 'Calories',
      unit: 'kcal',
      displayTier: 'core',
    });
    expect(isCalorieUsdaNbr('268')).toBe(false);
    expect(caloriePreference('208')).toBeLessThan(caloriePreference('957'));
    expect(caloriePreference('957')).toBeLessThan(caloriePreference('958'));
  });

  it('keeps vitamin A compounds as separate rows under Vitamin A (RAE)', () => {
    expect(canonicalNutrientByUsdaNbr('320')).toMatchObject({
      code: 'vitamin_a_rae',
      name: 'Vitamin A (RAE)',
      parentCode: null,
    });
    expect(canonicalNutrientByUsdaNbr('319')).toMatchObject({
      code: 'retinol',
      name: 'Retinol (preformed)',
      parentCode: 'vitamin_a_rae',
    });
    expect(canonicalNutrientByUsdaNbr('321')).toMatchObject({
      code: 'beta_carotene',
      name: 'Beta-carotene',
      parentCode: 'vitamin_a_rae',
    });
    expect(canonicalNutrientByUsdaNbr('322')?.code).toBe('alpha_carotene');
    expect(canonicalNutrientByUsdaNbr('334')?.code).toBe('beta_cryptoxanthin');
  });

  it('normalizes USDA all-caps units', () => {
    expect(normalizeNutrientUnit('KCAL')).toBe('kcal');
    expect(normalizeNutrientUnit('G')).toBe('g');
    expect(normalizeNutrientUnit('MG')).toBe('mg');
    expect(normalizeNutrientUnit('UG')).toBe('mcg');
    expect(normalizeNutrientUnit('IU')).toBe('IU');
    expect(normalizeNutrientUnit('kJ')).toBe('kJ');
  });
});
