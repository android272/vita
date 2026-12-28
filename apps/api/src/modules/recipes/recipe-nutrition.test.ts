import type { FoodRecord, RecipeNutritionResponse } from '@vita/types';
import { describe, expect, it } from 'vitest';
import { FoodNotFoundError } from '../../catalog/food.repository.js';
import type { FoodService } from '../../catalog/food.service.js';
import type { FileAssetService } from '../../files/file-asset.service.js';
import { buildRecipeNutrition } from './recipe-nutrition.js';
import type { RecipeIngredientRecord, RecipeRecord } from './recipe.js';
import type { RecipeRepository } from './recipe.repository.js';
import { RecipeService } from './recipe.service.js';

const flourId = '11111111-1111-4111-8111-111111111111';
const oilId = '22222222-2222-4222-8222-222222222222';
const goneId = '33333333-3333-4333-8333-333333333333';

describe('buildRecipeNutrition', () => {
  it('returns complete per-recipe totals and divides them by stored servings', () => {
    const recipe = recipeOf('4', [line('flour', '200', 'g', flourId, 'flour')]);
    const result = buildRecipeNutrition(
      recipe,
      [energyFood(flourId, 'Flour')],
      undefined,
    );

    expect(result).toMatchObject({
      recipeId: recipe.id,
      storedServings: '4',
      servings: '4',
      servingsSource: 'stored',
      status: 'complete',
      issues: [],
    });
    expect(result.perRecipe).toEqual([nutrient(200, 'complete', [])]);
    expect(result.perServing).toEqual([nutrient(50, 'complete', [])]);
    expect(result.ingredients[0]).toMatchObject({
      ingredientId: 'flour',
      name: 'flour',
      quantity: '200',
      unit: 'g',
      foodId: flourId,
      grams: 200,
      status: 'calculated',
      issues: [],
    });
  });

  it('uses a servings query as the divisor and leaves per-recipe totals unchanged', () => {
    const recipe = recipeOf('4', [line('flour', '200', 'g', flourId, 'flour')]);
    const foods = [energyFood(flourId, 'Flour')];
    const stored = buildRecipeNutrition(recipe, foods, undefined);
    const override = buildRecipeNutrition(recipe, foods, '2');

    expect(stored.perRecipe[0]?.amount).toBe(200);
    expect(stored.perServing?.[0]?.amount).toBe(50);
    expect(override).toMatchObject({
      storedServings: '4',
      servings: '2',
      servingsSource: 'query',
      status: 'complete',
    });
    expect(override.perRecipe[0]?.amount).toBe(stored.perRecipe[0]?.amount);
    expect(override.perServing?.[0]?.amount).toBe(100);
    expect(override.ingredients[0]?.quantity).toBe('200');
  });

  it('adjusts per-serving values when the stored servings change', () => {
    const foods = [energyFood(flourId, 'Flour')];
    const four = buildRecipeNutrition(
      recipeOf('4', [line('flour', '200', 'g', flourId, 'flour')]),
      foods,
      undefined,
    );
    const two = buildRecipeNutrition(
      recipeOf('2', [line('flour', '200', 'g', flourId, 'flour')]),
      foods,
      undefined,
    );

    expect(four.perRecipe[0]?.amount).toBe(two.perRecipe[0]?.amount);
    expect(four.perServing?.[0]?.amount).toBe(50);
    expect(two.servingsSource).toBe('stored');
    expect(two.servings).toBe('2');
    expect(two.perServing?.[0]?.amount).toBe(100);
  });

  it('reports a missing Food link and a volume line with no portion or density', () => {
    const result = buildRecipeNutrition(
      recipeOf('2', [
        line('flour', '100', 'g', flourId, 'flour'),
        line('salt', '1', 'tsp', null, 'salt'),
        line('oil', '1', 'cup', oilId, 'oil'),
      ]),
      [energyFood(flourId, 'Flour'), energyFood(oilId, 'Oil')],
      undefined,
    );

    expect(result.status).toBe('partial');
    expect(result.perRecipe[0]).toMatchObject({
      amount: 100,
      status: 'partial',
      excludedIngredientIds: ['salt', 'oil'],
    });
    expect(result.perServing?.[0]).toMatchObject({
      amount: 50,
      status: 'partial',
    });
    expect(result.ingredients.map((ingredient) => ingredient.status)).toEqual([
      'calculated',
      'uncalculated',
      'uncalculated',
    ]);
    expect(result.issues.map((issue) => issue.code)).toEqual([
      'MISSING_FOOD',
      'MISSING_VOLUME_CONVERSION',
    ]);
    expect(result.issues[0]).toMatchObject({
      ingredientId: 'salt',
      ingredientName: 'salt',
      foodId: null,
      message: 'Ingredient "salt" has no Food link, so it was not calculated.',
    });
    expect(result.issues[1]).toMatchObject({
      code: 'MISSING_VOLUME_CONVERSION',
      ingredientId: 'oil',
      ingredientName: 'oil',
      foodId: oilId,
      nutrientCode: null,
    });
    expect(result.ingredients[1]?.issues[0]?.message).toBe(
      'Ingredient "salt" has no Food link, so it was not calculated.',
    );
    expect(result.ingredients[2]?.issues[0]?.code).toBe(
      'MISSING_VOLUME_CONVERSION',
    );
    expect(result.issues[1]?.message).toContain('Ingredient "oil"');
    expect(result.issues[1]?.message).not.toContain(oilId);
  });

  it('stays complete when an ingredient lacks sucrose or a vitamin', () => {
    const recipe = recipeOf('1', [
      line('beef', '100', 'g', flourId, 'beef'),
      line('sugar', '10', 'g', oilId, 'sugar'),
    ]);
    const result = buildRecipeNutrition(
      recipe,
      [
        catalogFood(flourId, 'Ground beef', [
          nutrientAmount('calories', 'Calories', 'kcal', '250', 'core', 10),
          nutrientAmount('protein', 'Protein', 'g', '20', 'core', 60),
        ]),
        catalogFood(oilId, 'Sugar', [
          nutrientAmount('calories', 'Calories', 'kcal', '400', 'core', 10),
          nutrientAmount('protein', 'Protein', 'g', '0', 'core', 60),
          nutrientAmount(
            'sucrose',
            'Sucrose',
            'g',
            '100',
            'detailed',
            1110,
            'total_sugars',
          ),
        ]),
      ],
      undefined,
    );

    expect(result.status).toBe('complete');
    expect(result.issues).toEqual([]);
    expect(result.perRecipe.map((total) => total.code)).toEqual([
      'calories',
      'protein',
      'sucrose',
    ]);
    expect(result.perRecipe[0]).toMatchObject({
      displayTier: 'core',
      displayOrder: 10,
      parentCode: null,
    });
    expect(result.perRecipe[2]).toMatchObject({
      code: 'sucrose',
      displayTier: 'detailed',
      parentCode: 'total_sugars',
      displayOrder: 1110,
      status: 'partial',
    });
  });

  it('summarizes a missing core macro by ingredient name', () => {
    const recipe = recipeOf('1', [
      line(
        '7aac1a43-1111-4111-8111-111111111111',
        '100',
        'g',
        flourId,
        'flour',
      ),
      line('7aac1a43-2222-4222-8222-222222222222', '50', 'g', oilId, 'butter'),
    ]);
    const result = buildRecipeNutrition(
      recipe,
      [
        catalogFood(flourId, 'Flour', [
          nutrientAmount('calories', 'Calories', 'kcal', '360', 'core', 10),
          nutrientAmount('protein', 'Protein', 'g', '10', 'core', 60),
        ]),
        catalogFood(oilId, 'Butter', [
          nutrientAmount('calories', 'Calories', 'kcal', '700', 'core', 10),
        ]),
      ],
      undefined,
    );

    expect(result.status).toBe('partial');
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]).toMatchObject({
      code: 'MISSING_NUTRIENT',
      ingredientName: 'butter',
      message:
        'Ingredient "butter" is missing Protein, so that total does not include this ingredient.',
    });
    expect(result.issues[0]?.message).not.toContain(
      '7aac1a43-2222-4222-8222-222222222222',
    );
  });
});

describe('RecipeService nutrition', () => {
  it('treats a food the catalog can no longer read as missing', async () => {
    const stored = recipeOf('2', [
      line('flour', '100', 'g', flourId, 'flour'),
      line('gone', '50', 'g', goneId, 'gone'),
    ]);
    const reads: Array<[string, string]> = [];
    const foods = {
      get(householdId: string, id: string) {
        reads.push([householdId, id]);
        if (id === goneId) {
          return Promise.reject(new FoodNotFoundError(id));
        }
        return Promise.resolve(energyFood(id, 'Flour'));
      },
    } as unknown as FoodService;
    const service = new RecipeService(
      repoReturning(stored),
      foods,
      idleFiles(),
    );

    const result = await service.nutrition(
      { householdId: 'home', moduleId: 'recipes' },
      stored.id,
    );

    expect(reads).toEqual([
      ['home', flourId],
      ['home', goneId],
    ]);
    expect(result.status).toBe('partial');
    expect(result.servingsSource).toBe('stored');
    expect(result.perRecipe[0]?.amount).toBe(100);
    expect(result.issues.map((issue) => issue.code)).toEqual(['MISSING_FOOD']);
    expect(result.issues[0]).toMatchObject({
      ingredientId: 'gone',
      ingredientName: 'gone',
      foodId: goneId,
    });
  });

  it('passes a servings override through without writing the recipe', async () => {
    const stored = recipeOf('4', [line('flour', '200', 'g', flourId, 'flour')]);
    let writes = 0;
    const service = new RecipeService(
      {
        ...repoReturning(stored),
        update() {
          writes += 1;
          return Promise.resolve(stored);
        },
        setPhoto() {
          writes += 1;
          return Promise.resolve(stored);
        },
      } as unknown as RecipeRepository,
      {
        get(_householdId: string, id: string) {
          return Promise.resolve(energyFood(id, 'Flour'));
        },
      } as unknown as FoodService,
      idleFiles(),
    );

    const result = await service.nutrition(
      { householdId: 'home' },
      stored.id,
      '1',
    );

    expect(writes).toBe(0);
    expect(result.servingsSource).toBe('query');
    expect(result.storedServings).toBe('4');
    expect(result.servings).toBe('1');
    expect(result.perRecipe[0]?.amount).toBe(200);
    expect(result.perServing?.[0]?.amount).toBe(200);
  });
});

describe('sub-recipe nutrition', () => {
  it('adds half a batch of the sub-recipe nutrients', () => {
    const child = {
      ...recipeOf('4', [line('flour', '200', 'g', flourId, 'flour')]),
      id: 'child',
      title: 'Bisque',
    };
    const parent = recipeOf('2', [
      {
        ...line('bisque', '0.5', 'batch', null, 'Bisque'),
        subRecipeId: 'child',
      },
    ]);
    const result = buildRecipeNutrition(
      parent,
      [energyFood(flourId, 'Flour')],
      undefined,
      new Map([['child', child]]),
    );

    expect(result.status).toBe('complete');
    expect(result.perRecipe[0]?.amount).toBe(100);
    expect(result.perServing?.[0]?.amount).toBe(50);
    expect(result.ingredients[0]).toMatchObject({
      ingredientId: 'bisque',
      status: 'calculated',
      grams: null,
    });
  });

  it('includes nested sub-recipe nutrients in proportion to the amount used', () => {
    const stock = {
      ...recipeOf('2', [line('flour', '200', 'g', flourId, 'flour')]),
      id: 'stock',
    };
    const bisque = {
      ...recipeOf('4', [
        {
          ...line('stock-line', '1', 'batch', null, 'Stock'),
          subRecipeId: 'stock',
        },
      ]),
      id: 'bisque',
    };
    const parent = recipeOf('2', [
      {
        ...line('bisque-line', '2', 'serving', null, 'Bisque'),
        subRecipeId: 'bisque',
      },
    ]);
    const result = buildRecipeNutrition(
      parent,
      [energyFood(flourId, 'Flour')],
      undefined,
      new Map([
        ['stock', stock],
        ['bisque', bisque],
      ]),
    );

    expect(result.perRecipe[0]?.amount).toBe(100);
  });

  it('leaves an inaccessible sub-recipe out of the totals', () => {
    const parent = recipeOf('2', [
      {
        ...line('secret', '1', 'batch', null, 'Secret sauce'),
        subRecipeId: 'hidden',
      },
    ]);
    const result = buildRecipeNutrition(
      parent,
      [energyFood(flourId, 'Flour')],
      undefined,
      new Map(),
    );

    expect(result.status).toBe('partial');
    expect(result.perRecipe).toEqual([]);
    expect(result.issues[0]?.message).toMatch(/unavailable/);
    expect(result.issues[0]?.message).not.toMatch(/flour/i);
  });
});

function nutrient(
  amount: number,
  status: RecipeNutritionResponse['status'],
  excludedIngredientIds: string[],
): RecipeNutritionResponse['perRecipe'][number] {
  return {
    code: 'ENERC_KCAL',
    name: 'Energy',
    unit: 'kcal',
    amount,
    status,
    excludedIngredientIds,
    displayTier: 'core',
    parentCode: null,
    displayOrder: 90,
  };
}

function nutrientAmount(
  code: string,
  name: string,
  unit: string,
  amountPer100g: string,
  displayTier: FoodRecord['nutrients'][number]['displayTier'],
  displayOrder: number,
  parentCode: string | null = null,
): FoodRecord['nutrients'][number] {
  return {
    id: `${code}-n`,
    code,
    name,
    unit,
    amountPer100g,
    displayTier,
    parentCode,
    displayOrder,
  };
}

function catalogFood(
  id: string,
  name: string,
  nutrients: FoodRecord['nutrients'],
): FoodRecord {
  return {
    ...energyFood(id, name),
    nutrients,
  };
}

function energyFood(id: string, name: string): FoodRecord {
  return {
    id,
    householdId: 'home',
    name,
    description: null,
    source: 'USER',
    sourceId: id,
    category: null,
    brand: null,
    createdById: 'user',
    nutrients: [
      {
        id: `${id}-energy`,
        code: 'ENERC_KCAL',
        name: 'Energy',
        unit: 'kcal',
        amountPer100g: '100',
      },
    ],
    portions: [],
    createdAt: '2026-12-21T00:00:00.000Z',
    updatedAt: '2026-12-21T00:00:00.000Z',
  };
}

function line(
  id: string,
  quantity: string,
  unit: string,
  foodId: string | null,
  name: string,
): RecipeIngredientRecord {
  return {
    id,
    position: 0,
    quantity,
    quantityDisplay: quantity,
    quantityFormat: 'decimal',
    quantityNumerator: '1',
    quantityDenominator: '1',
    unit,
    foodId,
    subRecipeId: null,
    subRecipe: null,
    name,
    note: null,
  };
}

function recipeOf(
  servings: string,
  ingredients: RecipeIngredientRecord[],
): RecipeRecord {
  return {
    id: 'recipe-1',
    householdId: 'home',
    moduleId: 'recipes',
    title: 'Loaf',
    description: null,
    prepMinutes: null,
    cookMinutes: null,
    servings,
    sourceUrl: null,
    unitSystem: null,
    tags: [],
    photoFileAssetId: null,
    ingredients: ingredients.map((ingredient, position) => ({
      ...ingredient,
      position,
    })),
    steps: [],
    ingredientHeadings: [],
    stepHeadings: [],
    extraTimes: [],
    createdById: 'user',
    ownershipScope: 'HOUSEHOLD',
    visibility: 'HOUSEHOLD',
    privacyControllerUserId: 'user',
    sensitivity: 'STANDARD',
    lastCookedAt: null,
    createdAt: new Date('2026-12-21T00:00:00.000Z'),
    updatedAt: new Date('2026-12-21T00:00:00.000Z'),
  };
}

function repoReturning(stored: RecipeRecord): RecipeRepository {
  return {
    find(scope: { householdId: string; moduleId: string }, id: string) {
      if (
        scope.householdId === stored.householdId &&
        scope.moduleId === stored.moduleId &&
        id === stored.id
      ) {
        return Promise.resolve(stored);
      }
      return Promise.resolve(null);
    },
  } as unknown as RecipeRepository;
}

function idleFiles(): FileAssetService {
  return {
    get() {
      return Promise.reject(new Error('get was not expected'));
    },
  } as unknown as FileAssetService;
}
