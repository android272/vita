import { describe, expect, it } from 'vitest';
import {
  buildNutritionFacts,
  flattenNutritionRows,
  formatNutritionValue,
  netCarbsAmount,
  normalizeNutritionUnit,
  type NutritionFactsNutrient,
} from './nutrition-facts';

function nutrient(
  overrides: Partial<NutritionFactsNutrient> &
    Pick<NutritionFactsNutrient, 'code' | 'name'>,
): NutritionFactsNutrient {
  return {
    unit: 'g',
    displayTier: 'core',
    parentCode: null,
    displayOrder: 10,
    amount: 1,
    ...overrides,
  };
}

describe('nutrition facts helpers', () => {
  it('normalizes units and formats values', () => {
    expect(normalizeNutritionUnit('KCAL')).toBe('kcal');
    expect(normalizeNutritionUnit('G')).toBe('g');
    expect(normalizeNutritionUnit('MG')).toBe('mg');
    expect(normalizeNutritionUnit('UG')).toBe('mcg');
    expect(formatNutritionValue(12.5, 'G')).toBe('12.5 g');
    expect(formatNutritionValue(null, 'mg')).toBe('unavailable');
  });

  it('computes net carbs as max(0, carbohydrates - fiber)', () => {
    expect(netCarbsAmount(20, 5)).toBe(15);
    expect(netCarbsAmount(20, null)).toBe(20);
    expect(netCarbsAmount(4, 10)).toBe(0);
    expect(netCarbsAmount(null, 2)).toBeNull();
  });

  it('nests fiber, sugars, and net carbs under total carbohydrates', () => {
    const facts = buildNutritionFacts([
      nutrient({
        code: 'calories',
        name: 'Calories',
        unit: 'kcal',
        displayOrder: 10,
        amount: 200,
        secondaryAmount: 800,
      }),
      nutrient({
        code: 'total_fat',
        name: 'Total Fat',
        displayOrder: 20,
        amount: 8,
      }),
      nutrient({
        code: 'saturated_fat',
        name: 'Saturated Fat',
        parentCode: 'total_fat',
        displayOrder: 21,
        amount: 2,
      }),
      nutrient({
        code: 'trans_fat',
        name: 'Trans Fat',
        parentCode: 'total_fat',
        displayOrder: 22,
        amount: 0,
      }),
      nutrient({
        code: 'total_carbohydrates',
        name: 'Total Carbohydrates',
        displayOrder: 50,
        amount: 30,
        secondaryAmount: 120,
      }),
      nutrient({
        code: 'dietary_fiber',
        name: 'Dietary Fiber',
        parentCode: 'total_carbohydrates',
        displayOrder: 51,
        amount: 6,
        secondaryAmount: 24,
      }),
      nutrient({
        code: 'total_sugars',
        name: 'Total Sugars',
        parentCode: 'total_carbohydrates',
        displayOrder: 52,
        amount: 10,
      }),
      nutrient({
        code: 'protein',
        name: 'Protein',
        displayOrder: 60,
        amount: 12,
      }),
    ]);

    expect(facts.core.map((row) => row.name)).toEqual([
      'Calories',
      'Total Fat',
      'Total Carbohydrates',
      'Protein',
    ]);
    const fat = facts.core.find((row) => row.code === 'total_fat');
    expect(fat?.children.map((row) => row.name)).toEqual([
      'Saturated Fat',
      'Trans Fat',
    ]);
    const carbs = facts.core.find((row) => row.code === 'total_carbohydrates');
    expect(carbs?.children.map((row) => row.name)).toEqual([
      'Dietary Fiber',
      'Total Sugars',
      'Net Carbs',
    ]);
    const net = carbs?.children.find((row) => row.code === 'net_carbs');
    expect(net?.amount).toBe(24);
    expect(net?.secondaryAmount).toBe(96);
  });

  it('treats missing fiber as zero when computing net carbs', () => {
    const facts = buildNutritionFacts([
      nutrient({
        code: 'total_carbohydrates',
        name: 'Total Carbohydrates',
        displayOrder: 50,
        amount: 18,
      }),
    ]);
    const carbs = facts.core[0];
    expect(carbs?.children.map((row) => row.name)).toEqual(['Net Carbs']);
    expect(carbs?.children[0]?.amount).toBe(18);
  });

  it('nests vitamin compound children under their parent', () => {
    const facts = buildNutritionFacts([
      nutrient({
        code: 'vitamin_a_rae',
        name: 'Vitamin A (RAE)',
        unit: 'mcg',
        displayTier: 'vitamin_mineral',
        displayOrder: 200,
        amount: 90,
      }),
      nutrient({
        code: 'retinol',
        name: 'Retinol (preformed)',
        unit: 'mcg',
        displayTier: 'detailed',
        parentCode: 'vitamin_a_rae',
        displayOrder: 201,
        amount: 40,
      }),
      nutrient({
        code: 'beta_carotene',
        name: 'Beta-carotene',
        unit: 'mcg',
        displayTier: 'detailed',
        parentCode: 'vitamin_a_rae',
        displayOrder: 202,
        amount: 50,
      }),
      nutrient({
        code: 'folate_dfe',
        name: 'Folate (DFE)',
        unit: 'mcg',
        displayTier: 'vitamin_mineral',
        displayOrder: 310,
        amount: 20,
      }),
      nutrient({
        code: 'food_folate',
        name: 'Food Folate',
        unit: 'mcg',
        displayTier: 'detailed',
        parentCode: 'folate_dfe',
        displayOrder: 311,
        amount: 12,
      }),
      nutrient({
        code: 'folic_acid',
        name: 'Folic Acid',
        unit: 'mcg',
        displayTier: 'detailed',
        parentCode: 'folate_dfe',
        displayOrder: 312,
        amount: 8,
      }),
    ]);

    expect(facts.vitamins.map((row) => row.name)).toEqual([
      'Vitamin A (RAE)',
      'Folate (DFE)',
    ]);
    expect(facts.vitamins[0]?.children.map((row) => row.name)).toEqual([
      'Retinol (preformed)',
      'Beta-carotene',
    ]);
    expect(facts.vitamins[1]?.children.map((row) => row.name)).toEqual([
      'Food Folate',
      'Folic Acid',
    ]);
    expect(facts.detailed).toEqual([]);
  });

  it('restores core and vitamin tiers when the catalog still has default metadata', () => {
    const facts = buildNutritionFacts([
      nutrient({
        code: 'calories',
        name: 'Calories',
        unit: 'kcal',
        displayTier: 'detailed',
        displayOrder: 100000,
        amount: 160,
      }),
      nutrient({
        code: 'vitamin_a_rae',
        name: 'Vitamin A (RAE)',
        unit: 'mcg',
        displayTier: 'detailed',
        displayOrder: 100000,
        amount: 800,
      }),
      nutrient({
        code: 'beta_carotene',
        name: 'Beta-carotene',
        unit: 'mcg',
        displayTier: 'detailed',
        displayOrder: 100000,
        amount: 9600,
      }),
    ]);
    expect(facts.core.map((row) => row.name)).toEqual(['Calories']);
    expect(facts.vitamins.map((row) => row.name)).toEqual(['Vitamin A (RAE)']);
    expect(facts.vitamins[0]?.children.map((row) => row.name)).toEqual([
      'Beta-carotene',
    ]);
  });

  it('hides zero-value detailed nutrients unless asked to include them', () => {
    const nutrients = [
      nutrient({
        code: 'sucrose',
        name: 'Sucrose',
        displayTier: 'detailed',
        parentCode: 'total_sugars',
        displayOrder: 1110,
        amount: 4,
      }),
      nutrient({
        code: 'leucine',
        name: 'Leucine',
        displayTier: 'detailed',
        parentCode: 'protein',
        displayOrder: 1430,
        amount: 0,
      }),
    ];
    const hidden = buildNutritionFacts(nutrients);
    expect(
      flattenNutritionRows(hidden.detailed).map((row) => row.name),
    ).toEqual(['Sucrose']);
    expect(hidden.detailedZeroCount).toBe(1);

    const shown = buildNutritionFacts(nutrients, {
      includeDetailedZeros: true,
    });
    expect(flattenNutritionRows(shown.detailed).map((row) => row.name)).toEqual(
      ['Sucrose', 'Leucine'],
    );
  });
});
