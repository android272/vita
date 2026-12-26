import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { FoodRecord } from '@vita/types';
import {
  convert,
  density,
  quantity,
  type MassUnitId,
  type VolumeUnitId,
} from '@vita/units';
import {
  NUTRITION_CALCULATION_STATUSES,
  NUTRITION_INGREDIENT_STATUSES,
  NUTRITION_ISSUE_CODES,
  calculateRecipeNutrition,
  type NutritionCalculationInput,
  type NutritionFoodInput,
  type NutritionIngredientInput,
  type NutritionCalculationResult,
} from './index.js';

const MASS_CASES: ReadonlyArray<readonly [MassUnitId, number]> = [
  ['mg', 250_000],
  ['g', 250],
  ['kg', 0.25],
  ['oz', 8],
  ['lb', 1],
];

const MASS_ALIASES: ReadonlyArray<readonly [string, MassUnitId, number]> = [
  ['milligrams', 'mg', 250_000],
  ['grams', 'g', 250],
  ['kilograms', 'kg', 0.25],
  ['ounces', 'oz', 8],
  ['pounds', 'lb', 1],
];

const VOLUME_CASES: ReadonlyArray<readonly [VolumeUnitId, number]> = [
  ['tsp', 2],
  ['tbsp', 1],
  ['fl oz', 4],
  ['cup', 1],
  ['pint', 0.5],
  ['quart', 0.25],
  ['gallon', 0.1],
  ['mL', 250],
  ['L', 0.25],
];

describe('calculateRecipeNutrition mass', () => {
  it.each(MASS_CASES)(
    'converts %s to grams with @vita/units',
    (unit, amount) => {
      const expected = convert(quantity(amount, unit), 'g').amount;
      const result = calculate(probe('flour'), [
        { id: 'flour', foodId: 'flour', quantity: amount, unit },
      ]);

      expect(result.status).toBe('complete');
      expect(result.issues).toEqual([]);
      expect(result.ingredients[0]).toMatchObject({
        ingredientId: 'flour',
        status: 'calculated',
        grams: expected,
      });
      expect(result.perRecipe).toEqual([
        nutrient('MASS', 'Mass', 'g', expected, 'complete', []),
      ]);
      expect(result.servings).toBe(2);
      expect(result.perServing).toEqual([
        nutrient('MASS', 'Mass', 'g', expected / 2, 'complete', []),
      ]);
    },
  );

  it.each(MASS_ALIASES)('accepts the %s alias', (alias, unit, amount) => {
    const expected = convert(quantity(amount, unit), 'g').amount;
    const result = calculate(probe('flour'), [
      { id: 'flour', foodId: 'flour', quantity: amount, unit: alias },
    ]);

    expect(result.status).toBe('complete');
    expect(result.ingredients[0]?.grams).toBe(expected);
  });

  it('accepts decimal strings and surrounding spaces', () => {
    const result = calculate(probe('flour'), [
      { id: 'flour', foodId: 'flour', quantity: ' 125.5 ', unit: ' g ' },
    ]);

    expect(result.status).toBe('complete');
    expect(result.ingredients[0]?.grams).toBe(125.5);
    expect(result.perRecipe[0]?.amount).toBe(125.5);
  });

  it('does not need a density or a portion', () => {
    const result = calculate(
      probe('flour', { densityGramsPerMilliliter: 'nope' }),
      [{ id: 'flour', foodId: 'flour', quantity: 100, unit: 'g' }],
    );

    expect(result.status).toBe('complete');
    expect(result.ingredients[0]?.grams).toBe(100);
  });
});

describe('calculateRecipeNutrition volume', () => {
  it.each(VOLUME_CASES)(
    'converts %s with an explicit grams-per-milliliter density',
    (unit, amount) => {
      const expected = convert(quantity(amount, unit), 'g', {
        density: density(quantity(0.92, 'g'), quantity(1, 'mL')),
      }).amount;
      const result = calculate(
        probe('oil', { name: 'Olive oil', densityGramsPerMilliliter: '0.92' }),
        [{ id: 'oil', foodId: 'oil', quantity: amount, unit }],
      );

      expect(result.status).toBe('complete');
      expect(result.issues).toEqual([]);
      expect(result.ingredients[0]?.grams).toBe(expected);
      expect(result.perRecipe[0]?.amount).toBe(expected);
    },
  );

  it('accepts volume aliases and a numeric density', () => {
    const expected = convert(quantity(2, 'tbsp'), 'g', {
      density: density(quantity(1, 'g'), quantity(1, 'mL')),
    }).amount;
    const result = calculate(probe('milk', { densityGramsPerMilliliter: 1 }), [
      { id: 'milk', foodId: 'milk', quantity: 2, unit: 'tablespoons' },
    ]);

    expect(result.ingredients[0]?.grams).toBe(expected);
    expect(result.status).toBe('complete');
  });

  it('converts fluid-ounce aliases with density', () => {
    const expected = convert(quantity(2, 'fl oz'), 'g', {
      density: density(quantity(1, 'g'), quantity(1, 'mL')),
    }).amount;
    const result = calculate(probe('milk', { densityGramsPerMilliliter: 1 }), [
      { id: 'milk', foodId: 'milk', quantity: 2, unit: 'fl. oz.' },
    ]);

    expect(result.ingredients[0]?.grams).toBe(expected);
  });

  it('uses a volume-bearing FoodPortion as the density passed to @vita/units', () => {
    const food = probe('honey', {
      name: 'Honey',
      portions: [
        {
          id: 'cup',
          description: '1 cup',
          gramWeight: '339',
          volumeAmount: '1',
          volumeUnit: 'cup',
        },
      ],
    });
    const expected = convert(quantity(2, 'cup'), 'g', {
      density: density(quantity(339, 'g'), quantity(1, 'cup')),
    }).amount;
    const result = calculate(food, [
      { id: 'honey', foodId: 'honey', quantity: '2', unit: 'cup' },
    ]);

    expect(result.status).toBe('complete');
    expect(result.ingredients[0]?.grams).toBe(expected);
  });

  it('scales a metric portion onto another volume unit', () => {
    const food = probe('syrup', {
      portions: [
        {
          description: '100 mL',
          gramWeight: '140',
          volumeAmount: '100',
          volumeUnit: 'mL',
        },
      ],
    });
    const cup = convert(quantity(1, 'cup'), 'g', {
      density: density(quantity(140, 'g'), quantity(100, 'mL')),
    }).amount;
    const result = calculate(food, [
      { id: 'measured', foodId: 'syrup', quantity: 50, unit: 'mL' },
      { id: 'cup', foodId: 'syrup', quantity: 1, unit: 'cup' },
    ]);

    expect(result.status).toBe('complete');
    expect(result.ingredients[0]?.grams).toBe(70);
    expect(result.ingredients[1]?.grams).toBe(cup);
  });

  it('accepts a portion volume alias', () => {
    const expected = convert(quantity(1, 'cup'), 'g', {
      density: density(quantity(240, 'g'), quantity(240, 'mL')),
    }).amount;
    const result = calculate(
      probe('stock', {
        portions: [
          {
            description: '1 cup',
            gramWeight: 240,
            volumeAmount: 240,
            volumeUnit: 'milliliters',
          },
        ],
      }),
      [{ id: 'stock', foodId: 'stock', quantity: 1, unit: 'cup' }],
    );

    expect(result.ingredients[0]?.grams).toBe(expected);
    expect(result.status).toBe('complete');
  });

  it('prefers an exact volume portion over a different density', () => {
    const packed = convert(quantity(1, 'cup'), 'g', {
      density: density(quantity(120, 'g'), quantity(1, 'cup')),
    }).amount;
    const measured = convert(quantity(100, 'mL'), 'g', {
      density: density(quantity(1, 'g'), quantity(1, 'mL')),
    }).amount;
    const result = calculate(
      probe('flour', {
        densityGramsPerMilliliter: 1,
        portions: [
          {
            description: '1 cup packed',
            gramWeight: 120,
            volumeAmount: 1,
            volumeUnit: 'cup',
          },
          {
            description: '1 mL',
            gramWeight: 1,
            volumeAmount: 1,
            volumeUnit: 'mL',
          },
        ],
      }),
      [
        { id: 'packed', foodId: 'flour', quantity: 1, unit: 'cup' },
        { id: 'ml', foodId: 'flour', quantity: 100, unit: 'mL' },
      ],
    );

    expect(result.status).toBe('complete');
    expect(result.ingredients[0]?.grams).toBe(packed);
    expect(result.ingredients[0]?.grams).not.toBeCloseTo(236.588, 0);
    expect(result.ingredients[1]?.grams).toBe(measured);
  });

  it('uses agreeing volume portions and does not treat them as ambiguous', () => {
    const expected = convert(quantity(1, 'cup'), 'g', {
      density: density(quantity(240, 'g'), quantity(1, 'cup')),
    }).amount;
    const result = calculate(
      probe('sugar', {
        portions: [
          {
            description: '1 cup',
            gramWeight: 240,
            volumeAmount: 1,
            volumeUnit: 'cup',
          },
          {
            description: '2 cups',
            gramWeight: 480,
            volumeAmount: 2,
            volumeUnit: 'cup',
          },
        ],
      }),
      [{ id: 'sugar', foodId: 'sugar', quantity: 1, unit: 'cup' }],
    );

    expect(result.status).toBe('complete');
    expect(result.ingredients[0]?.grams).toBe(expected);
  });

  it('uses a described portion when the volume fields are absent', () => {
    const result = calculate(
      probe('flour', {
        portions: [{ description: '1 cup', gramWeight: '140' }],
      }),
      [{ id: 'flour', foodId: 'flour', quantity: 2, unit: 'cups' }],
    );

    expect(result.status).toBe('complete');
    expect(result.ingredients[0]?.grams).toBe(280);
  });

  it('prefers a described portion over an explicit density', () => {
    const result = calculate(
      probe('flour', {
        densityGramsPerMilliliter: 1,
        portions: [{ description: '1 cup', gramWeight: 140 }],
      }),
      [{ id: 'flour', foodId: 'flour', quantity: 1, unit: 'cup' }],
    );

    expect(result.status).toBe('complete');
    expect(result.ingredients[0]?.grams).toBe(140);
  });

  it('does not assume the density of water', () => {
    const result = calculate(probe('oil', { name: 'Olive oil' }), [
      { id: 'oil', foodId: 'oil', quantity: 250, unit: 'mL' },
    ]);

    expect(result.status).toBe('partial');
    expect(result.perRecipe).toEqual([]);
    expect(result.ingredients[0]).toMatchObject({
      status: 'uncalculated',
      grams: null,
    });
    expect(result.issues.map((issue) => issue.code)).toEqual([
      'MISSING_VOLUME_CONVERSION',
    ]);
    expect(result.issues[0]?.message).toBe(
      'Ingredient "Olive oil" unit "mL" cannot be converted to grams. No FoodPortion supplies a volume or a matching portion weight, and the food has no density in grams per milliliter.',
    );
  });

  it('reports an invalid density instead of skipping the ingredient', () => {
    const result = calculate(
      probe('oil', { name: 'Oil', densityGramsPerMilliliter: 0 }),
      [{ id: 'oil', foodId: 'oil', quantity: 1, unit: 'cup' }],
    );

    expect(result.perRecipe).toEqual([]);
    expect(result.issues).toEqual([
      expect.objectContaining({
        code: 'INVALID_DENSITY',
        ingredientId: 'oil',
        foodId: 'oil',
        message:
          'Ingredient "Oil" density must be a finite number of grams per milliliter greater than zero, received 0.',
      }),
    ]);
  });

  it('reports disagreeing volume portions and does not fall back to density', () => {
    const result = calculate(
      probe('flour', {
        name: 'Flour',
        densityGramsPerMilliliter: 1,
        portions: [
          {
            description: 'packed cup',
            gramWeight: 120,
            volumeAmount: 1,
            volumeUnit: 'cup',
          },
          {
            description: 'sifted cup',
            gramWeight: 240,
            volumeAmount: 1,
            volumeUnit: 'cup',
          },
        ],
      }),
      [{ id: 'flour', foodId: 'flour', quantity: 1, unit: 'cup' }],
    );

    expect(result.ingredients[0]?.grams).toBeNull();
    expect(result.perRecipe).toEqual([]);
    expect(result.issues[0]).toMatchObject({
      code: 'AMBIGUOUS_PORTION',
      ingredientId: 'flour',
    });
    expect(result.issues[0]?.message).toContain('packed cup');
    expect(result.issues[0]?.message).toContain('sifted cup');
    expect(result.issues[0]?.message).toContain('does not pick one');
  });

  it('reports a volume portion whose unit is not a volume unit', () => {
    const result = calculate(
      probe('stock', {
        name: 'Stock',
        portions: [
          {
            description: 'scoop',
            gramWeight: 20,
            volumeAmount: 1,
            volumeUnit: 'hands',
          },
        ],
      }),
      [{ id: 'stock', foodId: 'stock', quantity: 1, unit: 'cup' }],
    );

    expect(result.issues[0]).toMatchObject({
      code: 'INVALID_PORTION',
      message:
        'Ingredient "Stock" FoodPortion "scoop" has volume unit "hands", which is not a volume unit.',
    });
  });
});

describe('calculateRecipeNutrition count and portion', () => {
  it.each([
    ['clove', 'clove', 3, 5, 15],
    ['cloves', 'clove', 2, '4.5', 9],
    ['slice', 'slice', 4, 12, 48],
    ['slices', '1 slice', 2, 20, 40],
    ['pinch', 'pinch', 1, 0.3, 0.3],
    ['dash', 'dash', 2, '0.5', 1],
    ['each', 'each', 3, 50, 150],
  ] as const)(
    'converts %s with FoodPortion gram weight',
    (unit, description, quantityAmount, gramWeight, expected) => {
      const result = calculate(
        probe('food', {
          portions: [{ description, gramWeight }],
        }),
        [{ id: 'line', foodId: 'food', quantity: quantityAmount, unit }],
      );

      expect(result.status).toBe('complete');
      expect(result.issues).toEqual([]);
      expect(result.ingredients[0]?.grams).toBe(expected);
    },
  );

  it('treats a leading count in the description as the portion size', () => {
    const result = calculate(
      probe('bread', {
        name: 'Bread',
        portions: [{ description: '2 slices', gramWeight: '56' }],
      }),
      [{ id: 'bread', foodId: 'bread', quantity: 4, unit: 'slice' }],
    );

    expect(result.status).toBe('complete');
    expect(result.ingredients[0]?.grams).toBe(112);
  });

  it('uses one medium as the gram weight after the leading count', () => {
    const result = calculate(
      probe('apple', {
        portions: [{ description: '1 medium', gramWeight: 182 }],
      }),
      [{ id: 'apple', foodId: 'apple', quantity: 2, unit: 'medium' }],
    );

    expect(result.ingredients[0]?.grams).toBe(364);
    expect(result.status).toBe('complete');
  });

  it('matches a portion id without dividing by a leading description count', () => {
    const result = calculate(
      probe('bread', {
        portions: [{ id: 'thick', description: '2 slices', gramWeight: 56 }],
      }),
      [{ id: 'bread', foodId: 'bread', quantity: 1, unit: 'thick' }],
    );

    expect(result.ingredients[0]?.grams).toBe(56);
  });

  it('matches a custom portion name', () => {
    const result = calculate(
      probe('beans', {
        portions: [{ id: 'can', description: '1 can', gramWeight: '400' }],
      }),
      [{ id: 'beans', foodId: 'beans', quantity: '1.5', unit: 'can' }],
    );

    expect(result.ingredients[0]?.grams).toBe(600);
    expect(result.status).toBe('complete');
  });

  it('reports an unknown count instead of skipping it', () => {
    const result = calculate(
      probe('garlic', {
        name: 'Garlic',
        densityGramsPerMilliliter: 1,
      }),
      [{ id: 'garlic', foodId: 'garlic', quantity: 2, unit: 'clove' }],
    );

    expect(result.ingredients[0]?.grams).toBeNull();
    expect(result.perRecipe).toEqual([]);
    expect(result.issues).toEqual([
      expect.objectContaining({
        code: 'UNKNOWN_PORTION',
        ingredientId: 'garlic',
        foodId: 'garlic',
        message:
          'Ingredient "Garlic" unit "clove" does not match a FoodPortion, so that count cannot be converted to grams.',
      }),
    ]);
  });

  it('reports each, pinch, dash, and slice when no portion matches', () => {
    const units = ['each', 'pinch', 'dash', 'slice'] as const;
    const result = calculateRecipeNutrition({
      foods: units.map((unit) => probe(unit)),
      ingredients: units.map((unit) => ({
        id: unit,
        foodId: unit,
        quantity: 1,
        unit,
      })),
      servings: 1,
    });

    expect(result.perRecipe).toEqual([]);
    expect(result.issues.map((issue) => issue.code)).toEqual([
      'UNKNOWN_PORTION',
      'UNKNOWN_PORTION',
      'UNKNOWN_PORTION',
      'UNKNOWN_PORTION',
    ]);
  });

  it('reports an invalid portion gram weight', () => {
    const result = calculate(
      probe('garlic', {
        name: 'Garlic',
        portions: [{ description: 'clove', gramWeight: 'nope' }],
      }),
      [{ id: 'garlic', foodId: 'garlic', quantity: 1, unit: 'clove' }],
    );

    expect(result.issues[0]).toMatchObject({
      code: 'INVALID_PORTION',
      message:
        'Ingredient "Garlic" FoodPortion "clove" has gram weight "nope", which must be a finite number greater than zero.',
    });
    expect(result.perRecipe).toEqual([]);
  });

  it('reports ambiguous portions instead of picking one', () => {
    const result = calculate(
      probe('bread', {
        name: 'Bread',
        portions: [
          { description: 'slice', gramWeight: 10 },
          { description: 'slice', gramWeight: 20 },
        ],
      }),
      [{ id: 'bread', foodId: 'bread', quantity: 1, unit: 'slice' }],
    );

    expect(result.ingredients[0]?.grams).toBeNull();
    expect(result.issues[0]?.code).toBe('AMBIGUOUS_PORTION');
    expect(result.issues[0]?.message).toContain('does not pick one');
  });

  it('accepts agreeing duplicate portions', () => {
    const result = calculate(
      probe('bread', {
        portions: [
          { description: 'slice', gramWeight: 15 },
          { description: 'slices', gramWeight: 15 },
        ],
      }),
      [{ id: 'bread', foodId: 'bread', quantity: 2, unit: 'slice' }],
    );

    expect(result.status).toBe('complete');
    expect(result.ingredients[0]?.grams).toBe(30);
  });
});

describe('calculateRecipeNutrition totals', () => {
  it('sums per recipe and divides by fractional servings', () => {
    const result = calculateRecipeNutrition({
      foods: [
        {
          id: 'flour',
          name: 'Flour',
          nutrients: [
            nutrientInput('ENERC_KCAL', 'Energy', 'kcal', '200'),
            nutrientInput('PROCNT', 'Protein', 'g', 10),
          ],
        },
        {
          id: 'butter',
          name: 'Butter',
          nutrients: [
            nutrientInput('ENERC_KCAL', 'Energy', 'kcal', 100),
            nutrientInput('PROCNT', 'Protein', 'g', 5),
          ],
        },
      ],
      ingredients: [
        { id: 'flour', foodId: 'flour', quantity: 100, unit: 'g' },
        { id: 'butter', foodId: 'butter', quantity: '100', unit: 'g' },
      ],
      servings: '2.5',
    });

    expect(result.status).toBe('complete');
    expect(result.servings).toBe(2.5);
    expect(result.perRecipe).toEqual([
      nutrient('ENERC_KCAL', 'Energy', 'kcal', 300, 'complete', []),
      nutrient('PROCNT', 'Protein', 'g', 15, 'complete', []),
    ]);
    expect(result.perServing).toEqual([
      nutrient('ENERC_KCAL', 'Energy', 'kcal', 120, 'complete', []),
      nutrient('PROCNT', 'Protein', 'g', 6, 'complete', []),
    ]);
  });

  it('keeps a zero nutrient amount as a real contribution', () => {
    const result = calculate(
      {
        id: 'water',
        name: 'Water',
        nutrients: [nutrientInput('PROCNT', 'Protein', 'g', '0')],
      },
      [{ id: 'water', foodId: 'water', quantity: 100, unit: 'g' }],
      1,
    );

    expect(result.status).toBe('complete');
    expect(result.perRecipe[0]?.amount).toBe(0);
    expect(result.perServing?.[0]?.amount).toBe(0);
  });

  it('returns an empty complete recipe when nothing was added', () => {
    const result = calculateRecipeNutrition({
      foods: [],
      ingredients: [],
      servings: 4,
    });

    expect(result).toMatchObject({
      status: 'complete',
      servings: 4,
      perRecipe: [],
      perServing: [],
      ingredients: [],
      issues: [],
    });
  });

  it('doubles a half serving and keeps per-recipe totals when servings are one', () => {
    const half = calculate(
      probe('flour'),
      [{ id: 'flour', foodId: 'flour', quantity: 100, unit: 'g' }],
      0.5,
    );
    const one = calculate(
      probe('flour'),
      [{ id: 'flour', foodId: 'flour', quantity: 100, unit: 'g' }],
      1,
    );

    expect(half.perRecipe[0]?.amount).toBe(100);
    expect(half.perServing?.[0]?.amount).toBe(200);
    expect(one.perServing?.[0]?.amount).toBe(100);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, '', 'nope', '1/2'])(
    'keeps per-recipe totals when servings is %s',
    (servings) => {
      const result = calculate(
        probe('flour', { name: 'Flour' }),
        [{ id: 'flour', foodId: 'flour', quantity: 100, unit: 'g' }],
        servings,
      );

      expect(result.status).toBe('partial');
      expect(result.servings).toBeNull();
      expect(result.perServing).toBeNull();
      expect(result.perRecipe[0]?.amount).toBe(100);
      expect(result.perRecipe[0]?.status).toBe('complete');
      expect(result.ingredients[0]?.status).toBe('calculated');
      expect(result.issues.map((issue) => issue.code)).toEqual([
        'INVALID_SERVINGS',
      ]);
      expect(result.issues[0]?.ingredientId).toBeNull();
      expect(result.issues[0]?.message).toContain(
        'Per-serving totals were not calculated.',
      );
    },
  );

  it('accepts a FoodRecord without a database read', () => {
    const record: FoodRecord = {
      id: 'honey',
      householdId: null,
      name: 'Honey',
      description: null,
      source: 'USDA_FDC',
      sourceId: '19296',
      category: null,
      brand: null,
      createdById: null,
      nutrients: [
        {
          id: 'nutrient-1',
          code: 'ENERC_KCAL',
          name: 'Energy',
          unit: 'kcal',
          amountPer100g: '304',
        },
      ],
      portions: [
        {
          id: 'portion-1',
          description: '1 cup',
          gramWeight: '339',
          volumeAmount: '1',
          volumeUnit: 'cup',
        },
      ],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const grams = convert(quantity(1, 'cup'), 'g', {
      density: density(quantity(339, 'g'), quantity(1, 'cup')),
    }).amount;
    const result = calculateRecipeNutrition({
      foods: [asFood(record)],
      ingredients: [{ id: 'honey', foodId: 'honey', quantity: 1, unit: 'cup' }],
      servings: 1,
    });

    expect(result.status).toBe('complete');
    expect(result.ingredients[0]?.grams).toBe(grams);
    expect(result.perRecipe[0]).toMatchObject({
      code: 'ENERC_KCAL',
      amount: (grams / 100) * 304,
    });
  });
});

describe('calculateRecipeNutrition partial results', () => {
  it.each([
    [0, '0'],
    [-5, '-5'],
    [Number.NaN, 'NaN'],
    [Number.POSITIVE_INFINITY, 'Infinity'],
    ['', '""'],
    ['nope', '"nope"'],
    ['1/2', '"1/2"'],
  ] as const)(
    'reports quantity %s and does not add a zero contribution',
    (quantityAmount, received) => {
      const result = calculate(
        {
          id: 'flour',
          name: 'Flour',
          nutrients: [
            nutrientInput('ENERC_KCAL', 'Energy', 'kcal', 100),
            nutrientInput('ONLY_HERE', 'Only', 'mg', 9),
          ],
        },
        [{ id: 'flour', foodId: 'flour', quantity: quantityAmount, unit: 'g' }],
      );

      expect(result.status).toBe('partial');
      expect(result.perRecipe).toEqual([]);
      expect(result.ingredients[0]?.grams).toBeNull();
      expect(result.issues).toEqual([
        expect.objectContaining({
          code: 'INVALID_QUANTITY',
          ingredientId: 'flour',
          foodId: 'flour',
          message: `Ingredient "Flour" quantity must be a finite number greater than zero, received ${received}.`,
        }),
      ]);
    },
  );

  it('reports every failed ingredient and leaves its nutrients out', () => {
    const result = calculateRecipeNutrition({
      foods: [
        {
          id: 'flour',
          name: 'Flour',
          nutrients: [nutrientInput('ENERC_KCAL', 'Energy', 'kcal', 100)],
        },
        {
          id: 'oil',
          name: 'Olive oil',
          nutrients: [nutrientInput('VITD', 'Vitamin D', 'µg', 50)],
        },
        {
          id: 'garlic',
          name: 'Garlic',
          nutrients: [nutrientInput('VITD', 'Vitamin D', 'µg', 80)],
        },
      ],
      ingredients: [
        { id: 'good', foodId: 'flour', quantity: 100, unit: 'g' },
        { id: 'missing', foodId: 'nope', quantity: 1, unit: 'g' },
        { id: 'bad-qty', foodId: 'flour', quantity: 0, unit: 'g' },
        { id: 'volume', foodId: 'oil', quantity: 1, unit: 'cup' },
        { id: 'count', foodId: 'garlic', quantity: 2, unit: 'clove' },
        { id: 'length', foodId: 'flour', quantity: 1, unit: 'cm' },
        { id: 'unknown', foodId: 'flour', quantity: 1, unit: 'handful' },
      ],
      servings: 2,
    });

    expect(result.status).toBe('partial');
    expect(result.issues.map((issue) => issue.code)).toEqual([
      'MISSING_FOOD',
      'INVALID_QUANTITY',
      'MISSING_VOLUME_CONVERSION',
      'UNKNOWN_PORTION',
      'INCOMPATIBLE_UNIT',
      'UNKNOWN_UNIT',
    ]);
    expect(result.perRecipe.map((total) => total.code)).toEqual(['ENERC_KCAL']);
    expect(result.perRecipe[0]).toMatchObject({
      amount: 100,
      status: 'partial',
      excludedIngredientIds: [
        'missing',
        'bad-qty',
        'volume',
        'count',
        'length',
        'unknown',
      ],
    });
    expect(result.perServing?.[0]?.amount).toBe(50);
    expect(result.perServing?.[0]?.status).toBe('partial');
    expect(result.ingredients.map((line) => line.status)).toEqual([
      'calculated',
      'uncalculated',
      'uncalculated',
      'uncalculated',
      'uncalculated',
      'uncalculated',
      'uncalculated',
    ]);
    expect(result.issues.map((issue) => issue.ingredientId)).toEqual([
      'missing',
      'bad-qty',
      'volume',
      'count',
      'length',
      'unknown',
    ]);
  });

  it('marks a nutrient partial when another calculated ingredient lacks it', () => {
    const result = calculateRecipeNutrition({
      foods: [
        {
          id: 'flour',
          name: 'Flour',
          nutrients: [
            nutrientInput('ENERC_KCAL', 'Energy', 'kcal', 200),
            nutrientInput('PROCNT', 'Protein', 'g', 10),
          ],
        },
        {
          id: 'butter',
          name: 'Butter',
          nutrients: [nutrientInput('ENERC_KCAL', 'Energy', 'kcal', 100)],
        },
      ],
      ingredients: [
        { id: 'flour', foodId: 'flour', quantity: 100, unit: 'g' },
        { id: 'butter', foodId: 'butter', quantity: 100, unit: 'g' },
      ],
      servings: 2,
    });

    expect(result.status).toBe('partial');
    expect(result.perRecipe).toEqual([
      nutrient('ENERC_KCAL', 'Energy', 'kcal', 300, 'complete', []),
      nutrient('PROCNT', 'Protein', 'g', 10, 'partial', ['butter']),
    ]);
    expect(result.perServing).toEqual([
      nutrient('ENERC_KCAL', 'Energy', 'kcal', 150, 'complete', []),
      nutrient('PROCNT', 'Protein', 'g', 5, 'partial', ['butter']),
    ]);
    expect(result.issues).toEqual([
      {
        code: 'MISSING_NUTRIENT',
        message:
          'Ingredient "Butter" is missing Protein, so that total does not include this ingredient.',
        ingredientId: 'butter',
        foodId: 'butter',
        nutrientCode: 'PROCNT',
      },
    ]);
    expect(result.ingredients.map((line) => line.status)).toEqual([
      'calculated',
      'partial',
    ]);
  });

  it('reports a food with no nutrient rows', () => {
    const result = calculate({ id: 'salt', name: 'Salt', nutrients: [] }, [
      { id: 'salt', foodId: 'salt', quantity: 5, unit: 'g' },
    ]);

    expect(result.perRecipe).toEqual([]);
    expect(result.ingredients[0]).toMatchObject({
      status: 'partial',
      grams: 5,
    });
    expect(result.issues[0]).toMatchObject({
      code: 'MISSING_NUTRIENTS',
      message:
        'Ingredient "Salt" has no nutrient amounts, so its nutrition cannot be included.',
    });
  });

  it('reports an invalid nutrient value and still sums the valid ones', () => {
    const result = calculate(
      {
        id: 'flour',
        name: 'Flour',
        nutrients: [
          nutrientInput('ENERC_KCAL', 'Energy', 'kcal', 100),
          nutrientInput('PROCNT', 'Protein', 'g', 'abc'),
          nutrientInput('FAT', 'Fat', 'g', -1),
        ],
      },
      [{ id: 'flour', foodId: 'flour', quantity: 100, unit: 'g' }],
    );

    expect(result.perRecipe).toEqual([
      nutrient('ENERC_KCAL', 'Energy', 'kcal', 100, 'complete', []),
    ]);
    expect(result.issues.map((issue) => issue.code)).toEqual([
      'INVALID_NUTRIENT',
      'INVALID_NUTRIENT',
    ]);
    expect(result.issues.map((issue) => issue.nutrientCode)).toEqual([
      'PROCNT',
      'FAT',
    ]);
    expect(result.ingredients[0]?.status).toBe('partial');
  });

  it('does not pick one of two amounts for the same nutrient code', () => {
    const result = calculate(
      {
        id: 'flour',
        name: 'Flour',
        nutrients: [
          nutrientInput('ENERC_KCAL', 'Energy', 'kcal', 100),
          nutrientInput('PROCNT', 'Protein', 'g', 10),
          nutrientInput('PROCNT', 'Protein', 'g', 20),
        ],
      },
      [{ id: 'flour', foodId: 'flour', quantity: 100, unit: 'g' }],
    );

    expect(result.perRecipe.map((total) => total.code)).toEqual(['ENERC_KCAL']);
    expect(result.issues[0]).toMatchObject({
      code: 'DUPLICATE_NUTRIENT',
      nutrientCode: 'PROCNT',
    });
  });

  it('does not add a nutrient whose unit disagrees', () => {
    const result = calculateRecipeNutrition({
      foods: [
        {
          id: 'a',
          name: 'A',
          nutrients: [nutrientInput('ENERC', 'Energy', 'kcal', 100)],
        },
        {
          id: 'b',
          name: 'B',
          nutrients: [nutrientInput('ENERC', 'Energy', 'kJ', 400)],
        },
      ],
      ingredients: [
        { id: 'a', foodId: 'a', quantity: 100, unit: 'g' },
        { id: 'b', foodId: 'b', quantity: 100, unit: 'g' },
      ],
      servings: 1,
    });

    expect(result.perRecipe).toEqual([
      nutrient('ENERC', 'Energy', 'kcal', 100, 'partial', ['b']),
    ]);
    expect(result.issues[0]).toMatchObject({
      code: 'NUTRIENT_UNIT_MISMATCH',
      ingredientId: 'b',
      nutrientCode: 'ENERC',
    });
  });

  it('combines nutrient codes case-insensitively and keeps the first name', () => {
    const result = calculateRecipeNutrition({
      foods: [
        {
          id: 'a',
          nutrients: [nutrientInput('procnt', 'Protein', 'g', 10)],
        },
        {
          id: 'b',
          nutrients: [nutrientInput('PROCNT', 'Protein, total', 'G', 5)],
        },
      ],
      ingredients: [
        { id: 'a', foodId: 'a', quantity: 100, unit: 'g' },
        { id: 'b', foodId: 'b', quantity: 100, unit: 'g' },
      ],
      servings: 1,
    });

    expect(result.status).toBe('complete');
    expect(result.perRecipe).toEqual([
      nutrient('procnt', 'Protein', 'g', 15, 'complete', []),
    ]);
  });

  it('does not warn when an ingredient lacks a detailed or vitamin nutrient', () => {
    const result = calculateRecipeNutrition({
      foods: [
        {
          id: 'beef',
          name: 'Ground beef',
          nutrients: [
            {
              ...nutrientInput('calories', 'Calories', 'kcal', 250),
              displayTier: 'core',
            },
            {
              ...nutrientInput('protein', 'Protein', 'g', 20),
              displayTier: 'core',
            },
          ],
        },
        {
          id: 'sugar',
          name: 'Sugar',
          nutrients: [
            {
              ...nutrientInput('calories', 'Calories', 'kcal', 400),
              displayTier: 'core',
            },
            {
              ...nutrientInput('protein', 'Protein', 'g', 0),
              displayTier: 'core',
            },
            {
              ...nutrientInput('sucrose', 'Sucrose', 'g', 100),
              displayTier: 'detailed',
            },
            {
              ...nutrientInput('vitamin_c', 'Vitamin C', 'mg', 0),
              displayTier: 'vitamin_mineral',
            },
          ],
        },
      ],
      ingredients: [
        { id: 'beef', foodId: 'beef', quantity: 100, unit: 'g', name: 'beef' },
        {
          id: 'sugar',
          foodId: 'sugar',
          quantity: 10,
          unit: 'g',
          name: 'sugar',
        },
      ],
      servings: 1,
    });

    expect(result.status).toBe('complete');
    expect(result.issues).toEqual([]);
    expect(result.ingredients.map((line) => line.status)).toEqual([
      'calculated',
      'calculated',
    ]);
    expect(
      result.perRecipe.find((total) => total.code === 'sucrose'),
    ).toMatchObject({
      amount: 10,
      status: 'partial',
      excludedIngredientIds: ['beef'],
    });
  });

  it('summarizes missing core nutrients by ingredient and uses readable names', () => {
    const result = calculateRecipeNutrition({
      foods: [
        {
          id: 'flour-id',
          name: 'Flour',
          nutrients: [
            nutrientInput('calories', 'Calories', 'kcal', 360),
            nutrientInput('protein', 'Protein', 'g', 10),
          ],
        },
        {
          id: 'butter-id',
          name: 'Butter',
          nutrients: [nutrientInput('calories', 'Calories', 'kcal', 700)],
        },
      ],
      ingredients: [
        {
          id: '7aac1a43-1111-4111-8111-111111111111',
          foodId: 'flour-id',
          quantity: 100,
          unit: 'g',
          name: 'flour',
        },
        {
          id: '7aac1a43-2222-4222-8222-222222222222',
          foodId: 'butter-id',
          quantity: 50,
          unit: 'g',
          name: 'butter',
        },
      ],
      servings: 1,
    });

    expect(result.status).toBe('partial');
    expect(result.issues).toEqual([
      {
        code: 'MISSING_NUTRIENT',
        message:
          'Ingredient "butter" is missing Protein, so that total does not include this ingredient.',
        ingredientId: '7aac1a43-2222-4222-8222-222222222222',
        foodId: 'butter-id',
        nutrientCode: 'protein',
      },
    ]);
    expect(result.issues[0]?.message).not.toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
    );
    expect(result.issues[0]?.message).not.toMatch(/\b210\b/);
  });

  it('reports a missing food and a duplicate food without choosing a row', () => {
    const result = calculateRecipeNutrition({
      foods: [
        probe('flour', { name: 'Flour A' }),
        probe('flour', { name: 'Flour B' }),
      ],
      ingredients: [
        { id: 'dup', foodId: 'flour', quantity: 100, unit: 'g' },
        { id: 'gone', foodId: 'missing', quantity: 100, unit: 'g' },
        { id: 'blank', foodId: '  ', quantity: 100, unit: 'g' },
      ],
      servings: 1,
    });

    expect(result.perRecipe).toEqual([]);
    expect(result.issues.map((issue) => issue.code)).toEqual([
      'DUPLICATE_FOOD',
      'MISSING_FOOD',
      'MISSING_FOOD',
    ]);
    expect(result.issues[0]?.message).toContain('does not pick a row');
    expect(result.issues[1]?.message).toContain('has no readable Food');
    expect(result.issues[2]?.message).toContain('missing a Food link');
  });

  it('reports a length and an unknown unit', () => {
    const result = calculate(probe('noodle', { name: 'Noodle' }), [
      { id: 'length', foodId: 'noodle', quantity: 10, unit: 'cm' },
      { id: 'unknown', foodId: 'noodle', quantity: 1, unit: 'handful' },
    ]);

    expect(result.perRecipe).toEqual([]);
    expect(result.issues[0]?.message).toBe(
      'Ingredient "Noodle" unit "cm" is a length and cannot be converted to grams.',
    );
    expect(result.issues[1]?.message).toBe(
      'Ingredient "Noodle" unit "handful" is not a known unit and does not match a FoodPortion.',
    );
  });

  it('marks an uncalculated ingredient on every nutrient it did not contribute', () => {
    const result = calculateRecipeNutrition({
      foods: [
        {
          id: 'flour',
          name: 'Flour',
          nutrients: [nutrientInput('ENERC_KCAL', 'Energy', 'kcal', 100)],
        },
        {
          id: 'oil',
          name: 'Oil',
          nutrients: [nutrientInput('VITD', 'Vitamin D', 'µg', 5)],
        },
      ],
      ingredients: [
        { id: 'flour', foodId: 'flour', quantity: 200, unit: 'g' },
        { id: 'oil', foodId: 'oil', quantity: 1, unit: 'cup' },
      ],
      servings: 1,
    });

    expect(result.perRecipe).toEqual([
      nutrient('ENERC_KCAL', 'Energy', 'kcal', 200, 'partial', ['oil']),
    ]);
    expect(result.issues[0]?.code).toBe('MISSING_VOLUME_CONVERSION');
  });

  it('still sums both lines when an ingredient id is repeated', () => {
    const result = calculate(probe('flour'), [
      { id: 'line', foodId: 'flour', quantity: 100, unit: 'g' },
      { id: 'line', foodId: 'flour', quantity: 50, unit: 'g' },
    ]);

    expect(result.status).toBe('partial');
    expect(result.perRecipe[0]?.amount).toBe(150);
    expect(result.issues.map((issue) => issue.code)).toEqual([
      'DUPLICATE_INGREDIENT_ID',
      'DUPLICATE_INGREDIENT_ID',
    ]);
  });

  it('reports a missing ingredient id', () => {
    const result = calculate(probe('flour'), [
      { id: '  ', foodId: 'flour', quantity: 100, unit: 'g' },
    ]);

    expect(result.perRecipe).toEqual([]);
    expect(result.issues[0]?.code).toBe('INVALID_INGREDIENT');
  });
});

describe('calculateRecipeNutrition purity', () => {
  it('does not mutate the input and repeats the same result', () => {
    const input = freezeCalculation({
      foods: [
        probe('flour', {
          portions: [{ description: '1 cup', gramWeight: 140 }],
        }),
      ],
      ingredients: [{ id: 'flour', foodId: 'flour', quantity: 2, unit: 'cup' }],
      servings: 4,
    });
    const first = calculateRecipeNutrition(input);
    const second = calculateRecipeNutrition(input);

    expect(first).toEqual(second);
    expect(first.status).toBe('complete');
    expect(first.ingredients[0]?.grams).toBe(280);
    expect(input.ingredients[0]?.quantity).toBe(2);
    expect(input.foods[0]?.portions?.[0]?.gramWeight).toBe(140);
  });

  it('throws when the top-level collections are not arrays', () => {
    expect(() =>
      calculateRecipeNutrition(null as unknown as NutritionCalculationInput),
    ).toThrow(TypeError);
    expect(() =>
      calculateRecipeNutrition({
        foods: null as unknown as NutritionFoodInput[],
        ingredients: [],
        servings: 1,
      }),
    ).toThrow(TypeError);
    expect(() =>
      calculateRecipeNutrition({
        foods: [],
        ingredients: null as unknown as NutritionIngredientInput[],
        servings: 1,
      }),
    ).toThrow(TypeError);
  });

  it('exports the statuses and issue codes', () => {
    expect(NUTRITION_CALCULATION_STATUSES).toEqual(['complete', 'partial']);
    expect(NUTRITION_INGREDIENT_STATUSES).toEqual([
      'calculated',
      'partial',
      'uncalculated',
    ]);
    expect(NUTRITION_ISSUE_CODES).toContain('MISSING_VOLUME_CONVERSION');
    expect(NUTRITION_ISSUE_CODES).toContain('UNKNOWN_PORTION');
    expect(NUTRITION_ISSUE_CODES).toContain('MISSING_FOOD');
    expect(NUTRITION_ISSUE_CODES).toContain('INVALID_QUANTITY');
    expect(NUTRITION_ISSUE_CODES).toContain('MISSING_NUTRIENT');
    expect(NUTRITION_ISSUE_CODES).toContain('INVALID_SERVINGS');
  });

  it('does not touch a database, the filesystem, or the network', () => {
    const source = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), 'nutrition.ts'),
      'utf8',
    );

    expect(source).not.toMatch(/prisma|@prisma|from ['"]node:|from ['"]fs['"]/);
    expect(source).not.toMatch(/\bfetch\s*\(/);
    expect(source).not.toMatch(/process\.env/);
    expect(source).not.toMatch(/apps\/(api|web)/);
    expect(source).not.toMatch(/@vita\/(api|web|types)/);
  });
});

function calculate(
  food: NutritionFoodInput,
  ingredients: readonly NutritionIngredientInput[],
  servings: NutritionCalculationInput['servings'] = 2,
): NutritionCalculationResult {
  return calculateRecipeNutrition({
    foods: [food],
    ingredients,
    servings,
  });
}

function probe(
  id: string,
  overrides: Partial<Omit<NutritionFoodInput, 'id'>> = {},
): NutritionFoodInput {
  return {
    id,
    name: overrides.name ?? id,
    nutrients: overrides.nutrients ?? [nutrientInput('MASS', 'Mass', 'g', 100)],
    portions: overrides.portions,
    densityGramsPerMilliliter: overrides.densityGramsPerMilliliter,
  };
}

function nutrientInput(
  code: string,
  name: string,
  unit: string,
  amountPer100g: string | number,
) {
  return { code, name, unit, amountPer100g };
}

function nutrient(
  code: string,
  name: string,
  unit: string,
  amount: number,
  status: 'complete' | 'partial',
  excludedIngredientIds: readonly string[],
) {
  return { code, name, unit, amount, status, excludedIngredientIds };
}

function asFood(food: FoodRecord): NutritionFoodInput {
  return food;
}

function freezeCalculation(
  input: NutritionCalculationInput,
): NutritionCalculationInput {
  for (const food of input.foods) {
    Object.freeze(food.nutrients);
    for (const entry of food.nutrients) {
      Object.freeze(entry);
    }
    if (food.portions !== undefined) {
      Object.freeze(food.portions);
      for (const portion of food.portions) {
        Object.freeze(portion);
      }
    }
    Object.freeze(food);
  }
  Object.freeze(input.foods);
  for (const ingredient of input.ingredients) {
    Object.freeze(ingredient);
  }
  Object.freeze(input.ingredients);
  return Object.freeze(input);
}
