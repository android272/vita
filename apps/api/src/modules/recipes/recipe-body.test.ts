import { UNIT_IDS } from '@vita/units';
import { describe, expect, it } from 'vitest';
import { RecipeInputError } from './recipe.error.js';
import {
  parseCookRecipe,
  parseCreateRecipe,
  parseNutritionQuery,
  parseRecipeId,
  parseRecipeSearch,
  parseRecordCooked,
  parseUpdateRecipe,
} from './recipe-body.js';
import { normalizeRecipeDraft } from './recipe-validation.js';
import type { RecipeDraft } from './recipe.js';

describe('recipe request validation', () => {
  it('trims text, canonicalizes units, and defaults empty collections', () => {
    const parsed = parseCreateRecipe({
      title: '  Weeknight soup  ',
      description: '   ',
      servings: '4.50',
      prepMinutes: 10,
      cookMinutes: 0,
      sourceUrl: ' https://example.com/soup ',
      unitSystem: 'METRIC',
      tags: [' Soup ', 'weeknight'],
      ingredients: [
        {
          quantity: '2',
          unit: 'tablespoons',
          name: '  oil  ',
          note: ' ',
        },
      ],
      steps: [{ text: '  Simmer. ' }],
    });

    expect(parsed.clientHouseholdId).toBeUndefined();
    expect(parsed.draft).toMatchObject({
      title: 'Weeknight soup',
      description: null,
      servings: '4.5',
      prepMinutes: 10,
      cookMinutes: 0,
      sourceUrl: 'https://example.com/soup',
      unitSystem: 'METRIC',
      tags: ['Soup', 'weeknight'],
      ingredients: [
        {
          quantity: '2',
          quantityDisplay: '2',
          quantityFormat: 'decimal',
          quantityNumerator: '2',
          quantityDenominator: '1',
          unit: 'tbsp',
          foodId: null,
          subRecipeId: null,
          name: 'oil',
          note: null,
        },
      ],
      steps: [{ text: 'Simmer.' }],
      ingredientHeadings: [],
      stepHeadings: [],
      extraTimes: [],
    });
  });

  it('accepts every unit id from the units package', () => {
    const parsed = parseCreateRecipe({
      title: 'Units',
      servings: 1,
      ingredients: UNIT_IDS.map((unit) => ({
        quantity: '1',
        unit,
        name: unit,
      })),
      steps: [],
    });

    expect(
      parsed.draft.ingredients.map((ingredient) => ingredient.unit),
    ).toEqual([...UNIT_IDS]);
  });

  it('rejects a client module id, an unknown unit, and a bad recipe', () => {
    expect(() =>
      parseCreateRecipe({ title: 'Soup', servings: 1, moduleId: 'apothecary' }),
    ).toThrow(/moduleId is assigned by the recipe service/);
    expect(() =>
      parseCreateRecipe({
        title: 'Soup',
        servings: 1,
        ingredients: [{ quantity: 1, unit: 'bushel', name: 'wheat' }],
      }),
    ).toThrow(/unit from the units package/);
    expect(() => parseCreateRecipe({ title: '   ', servings: 2 })).toThrow(
      RecipeInputError,
    );
    expect(() => parseCreateRecipe({ title: 'Soup', servings: 0 })).toThrow(
      /greater than zero/,
    );
    expect(() => parseCreateRecipe({ title: 'Soup', servings: -1 })).toThrow(
      /cannot be negative/,
    );
    expect(() =>
      parseCreateRecipe({
        title: 'Soup',
        servings: 1,
        sourceUrl: 'javascript:alert(1)',
      }),
    ).toThrow(/http or https/);
    expect(() =>
      parseCreateRecipe({
        title: 'Soup',
        servings: 1,
        prepMinutes: 10.5,
      }),
    ).toThrow(/whole number/);
    expect(() =>
      parseCreateRecipe({
        title: 'Soup',
        servings: 1,
        tags: ['Soup', 'soup'],
      }),
    ).toThrow(/duplicated/);
    expect(() =>
      parseCreateRecipe({
        title: 'Soup',
        servings: 1,
        ingredients: [{ quantity: 1, unit: 'cup', name: 'broth', position: 4 }],
      }),
    ).toThrow(/outside the request: position/);
  });

  it('keeps a household claim off the stored draft', () => {
    const parsed = parseCreateRecipe({
      title: 'Soup',
      servings: 2,
      householdId: 'home-1',
    });

    expect(parsed.clientHouseholdId).toBe('home-1');
    expect(parsed.draft).not.toHaveProperty('householdId');
    expect(parsed.draft).not.toHaveProperty('moduleId');
  });

  it('replaces only the fields present on update', () => {
    const parsed = parseUpdateRecipe({
      title: 'Stew',
      ingredients: [{ quantity: '1', unit: 'clove', name: 'garlic' }],
      householdId: null,
    });

    expect(parsed.clientHouseholdId).toBeUndefined();
    expect(parsed.update).toEqual({
      title: 'Stew',
      ingredients: [
        {
          quantity: '1',
          quantityDisplay: '1',
          quantityFormat: 'decimal',
          quantityNumerator: '1',
          quantityDenominator: '1',
          unit: 'clove',
          foodId: null,
          subRecipeId: null,
          name: 'garlic',
          note: null,
        },
      ],
      ingredientHeadings: [],
    });
    expect(() => parseUpdateRecipe({ householdId: 'home-1' })).toThrow(
      /field to change/,
    );
    expect(() =>
      parseUpdateRecipe({ moduleId: 'brewery', title: 'Ale' }),
    ).toThrow(/moduleId is assigned/);
  });

  it('parses search text, one tag, and a max total time', () => {
    expect(
      parseRecipeSearch({
        q: '  soup  ',
        tag: 'Weeknight',
        maxTotalMinutes: '30',
      }).filter,
    ).toEqual({
      query: 'soup',
      tag: 'Weeknight',
      maxTotalMinutes: 30,
    });
    expect(parseRecipeSearch({}).filter).toEqual({
      query: null,
      tag: null,
      maxTotalMinutes: null,
    });
    expect(() => parseRecipeSearch({ moduleId: 'apothecary' })).toThrow(
      /moduleId is assigned/,
    );
    expect(() => parseRecipeSearch({ maxTotalMinutes: '-1' })).toThrow(
      /whole number/,
    );
    expect(() => parseRecipeSearch({ maxTotalMinutes: '20000' })).toThrow(
      /from 0 to/,
    );
    expect(() => parseRecipeSearch({ tag: ['a', 'b'] })).toThrow(
      /single values/,
    );
  });

  it('accepts a nutrition servings override and rejects extra query fields', () => {
    expect(parseNutritionQuery({})).toEqual({});
    expect(parseNutritionQuery({ servings: '4.50' })).toEqual({
      servings: '4.5',
    });
    expect(
      parseNutritionQuery({
        servings: '2',
        householdId: '11111111-1111-4111-8111-111111111111',
      }).clientHouseholdId,
    ).toBe('11111111-1111-4111-8111-111111111111');
    expect(() => parseNutritionQuery({ servings: '0' })).toThrow(
      /greater than zero/,
    );
    expect(() => parseNutritionQuery({ moduleId: 'apothecary' })).toThrow(
      /moduleId is assigned/,
    );
    expect(() => parseNutritionQuery({ servings: ['1', '2'] })).toThrow(
      /single values/,
    );
  });

  it('defaults cook to preview and applies on confirm or mode', () => {
    expect(parseCookRecipe({ servings: '2' })).toMatchObject({
      servings: '2',
      mode: 'preview',
      createFoodLog: false,
    });
    expect(parseCookRecipe({ servings: '2', confirm: true })).toMatchObject({
      mode: 'apply',
    });
    expect(
      parseCookRecipe({
        servings: '2',
        mode: 'apply',
        createFoodLog: true,
      }),
    ).toMatchObject({
      mode: 'apply',
      createFoodLog: true,
    });
    expect(() =>
      parseCookRecipe({ servings: '2', createFoodLog: true }),
    ).toThrow(/applied/);
    expect(() =>
      parseCookRecipe({ servings: '2', mode: 'preview', confirm: true }),
    ).toThrow(/do not agree/);
  });

  it('defaults a recorded cook to now and accepts a past timestamp', () => {
    expect(parseRecordCooked(undefined)).toEqual({});
    expect(parseRecordCooked({})).toEqual({});
    const past = '2026-12-20T18:30:00.000Z';
    expect(parseRecordCooked({ cookedAt: past }).cookedAt?.toISOString()).toBe(
      past,
    );
    expect(() => parseRecordCooked({ cookedAt: 'soon' })).toThrow(/ISO-8601/);
    expect(() =>
      parseRecordCooked({ cookedAt: '2999-01-01T00:00:00.000Z' }),
    ).toThrow(/future/);
    expect(() => parseRecordCooked({ lastCookedAt: past })).toThrow(
      /outside the request/,
    );
    expect(() =>
      parseCreateRecipe({ title: 'Soup', servings: 1, lastCookedAt: past }),
    ).toThrow(/outside the request/);
    expect(() => parseUpdateRecipe({ lastCookedAt: past })).toThrow(
      /outside the request/,
    );
  });

  it('requires a UUID recipe id', () => {
    expect(parseRecipeId('11111111-1111-4111-8111-111111111111')).toBe(
      '11111111-1111-4111-8111-111111111111',
    );
    expect(() => parseRecipeId('soup')).toThrow(/UUID/);
  });

  it('keeps fraction format and exact rationals for kitchen amounts', () => {
    const parsed = parseCreateRecipe({
      title: 'Broth',
      servings: 4,
      ingredients: [
        { quantity: '1/3', unit: 'cup', name: 'wine' },
        { quantity: '0.5', unit: 'tsp', name: 'salt' },
        { quantity: '1½', unit: 'cup', name: 'stock' },
      ],
    });

    expect(parsed.draft.ingredients).toEqual([
      {
        quantity: '0.333333',
        quantityDisplay: '1/3',
        quantityFormat: 'fraction',
        quantityNumerator: '1',
        quantityDenominator: '3',
        unit: 'cup',
        foodId: null,
        subRecipeId: null,
        name: 'wine',
        note: null,
      },
      {
        quantity: '0.5',
        quantityDisplay: '0.5',
        quantityFormat: 'decimal',
        quantityNumerator: '1',
        quantityDenominator: '2',
        unit: 'tsp',
        foodId: null,
        subRecipeId: null,
        name: 'salt',
        note: null,
      },
      {
        quantity: '1.5',
        quantityDisplay: '1 1/2',
        quantityFormat: 'fraction',
        quantityNumerator: '3',
        quantityDenominator: '2',
        unit: 'cup',
        foodId: null,
        subRecipeId: null,
        name: 'stock',
        note: null,
      },
    ]);
  });

  it('canonicalizes a service draft that did not come from HTTP', () => {
    const draft: RecipeDraft = {
      title: '  Tea  ',
      description: null,
      prepMinutes: null,
      cookMinutes: null,
      servings: '2.0',
      sourceUrl: null,
      unitSystem: null,
      tags: ['Warm'],
      ingredients: [
        {
          quantity: '1',
          unit: 'cups',
          foodId: 'AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE',
          name: 'water',
          note: null,
        },
      ],
      steps: [],
    };

    expect(normalizeRecipeDraft(draft).ingredients[0]).toMatchObject({
      unit: 'cup',
      foodId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    });
    expect(normalizeRecipeDraft(draft).title).toBe('Tea');
    expect(normalizeRecipeDraft(draft).servings).toBe('2');
  });

  it('stores named headings and rejects an empty heading or a bad position', () => {
    const parsed = parseCreateRecipe({
      title: 'Meatloaf',
      servings: 4,
      ingredients: [
        { quantity: '1', unit: 'lb', name: 'beef' },
        { quantity: '1/4', unit: 'cup', name: 'ketchup' },
      ],
      ingredientHeadings: [
        { name: ' Meatloaf ', beforeIndex: 0 },
        { name: 'Glaze', beforeIndex: 1 },
      ],
      steps: [{ text: 'Mix.' }, { text: 'Glaze.' }],
      stepHeadings: [{ name: 'Finish', beforeIndex: 1 }],
    });
    expect(parsed.draft.ingredientHeadings).toEqual([
      { name: 'Meatloaf', beforeIndex: 0 },
      { name: 'Glaze', beforeIndex: 1 },
    ]);
    expect(parsed.draft.stepHeadings).toEqual([
      { name: 'Finish', beforeIndex: 1 },
    ]);
    expect(() =>
      parseCreateRecipe({
        title: 'Meatloaf',
        servings: 4,
        ingredients: [{ quantity: '1', unit: 'lb', name: 'beef' }],
        ingredientHeadings: [{ name: '   ', beforeIndex: 0 }],
      }),
    ).toThrow(/required/);
    expect(() =>
      parseCreateRecipe({
        title: 'Meatloaf',
        servings: 4,
        ingredients: [{ quantity: '1', unit: 'lb', name: 'beef' }],
        ingredientHeadings: [{ name: 'Glaze', beforeIndex: 2 }],
      }),
    ).toThrow(/between 0 and 1/);
  });

  it('accepts a sub-recipe line in batches or servings and rejects measured units', () => {
    const parsed = parseCreateRecipe({
      title: 'Pot pie',
      servings: 4,
      ingredients: [
        {
          quantity: '1/2',
          unit: 'batches',
          subRecipeId: 'AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE',
          name: 'Pie crust',
        },
      ],
    });
    expect(parsed.draft.ingredients[0]).toMatchObject({
      quantityDisplay: '1/2',
      quantityFormat: 'fraction',
      unit: 'batch',
      foodId: null,
      subRecipeId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      name: 'Pie crust',
    });
    expect(() =>
      parseCreateRecipe({
        title: 'Pot pie',
        servings: 4,
        ingredients: [
          {
            quantity: '1',
            unit: 'cup',
            subRecipeId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
            name: 'Pie crust',
          },
        ],
      }),
    ).toThrow(/batch or serving/);
    expect(() =>
      parseCreateRecipe({
        title: 'Pot pie',
        servings: 4,
        ingredients: [
          {
            quantity: '1',
            unit: 'batch',
            foodId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
            subRecipeId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
            name: 'Pie crust',
          },
        ],
      }),
    ).toThrow(/cannot link both/);
  });

  it('stores named extra times in order and rejects a partial extra time', () => {
    const parsed = parseCreateRecipe({
      title: 'Dough',
      servings: 1,
      extraTimes: [
        { name: ' Rise ', minutes: 45 },
        { name: 'Rest', minutes: '10' },
      ],
    });
    expect(parsed.draft.extraTimes).toEqual([
      { name: 'Rise', minutes: 45 },
      { name: 'Rest', minutes: 10 },
    ]);
    expect(
      parseCreateRecipe({ title: 'Plain', servings: 1 }).draft.extraTimes,
    ).toEqual([]);
    expect(() =>
      parseCreateRecipe({
        title: 'Dough',
        servings: 1,
        extraTimes: [{ name: 'Rise' }],
      }),
    ).toThrow(/whole number of minutes/);
    expect(() =>
      parseCreateRecipe({
        title: 'Dough',
        servings: 1,
        extraTimes: [{ minutes: 20 }],
      }),
    ).toThrow(/required/);
  });
});
