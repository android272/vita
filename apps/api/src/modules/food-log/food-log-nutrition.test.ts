import type { FoodRecord } from '@vita/types';
import { describe, expect, it } from 'vitest';
import type {
  RecipeIngredientRecord,
  RecipeRecord,
} from '../recipes/recipe.js';
import {
  snapshotFoodNutrition,
  snapshotFreeTextNutrition,
  snapshotRecipeNutrition,
} from './food-log-nutrition.js';

const flourId = '11111111-1111-4111-8111-111111111111';

describe('food log nutrition snapshots', () => {
  it('scales a complete recipe by the logged servings', () => {
    const snapshot = snapshotRecipeNutrition(
      recipeOf('4', [line('flour', '200', 'g', flourId, 'flour')]),
      [energyFood(flourId, 'Flour', '100')],
      '2',
    );

    expect(snapshot).toMatchObject({
      status: 'complete',
      source: 'recipe',
      issues: [],
    });
    expect(snapshot.nutrients).toEqual([
      {
        code: 'ENERC_KCAL',
        name: 'Energy',
        unit: 'kcal',
        amount: 100,
        status: 'complete',
      },
    ]);
  });

  it('flags a recipe whose ingredient has no nutrition as partial or missing', () => {
    const snapshot = snapshotRecipeNutrition(
      recipeOf('2', [line('salt', '1', 'g', flourId, 'salt')]),
      [energyFood(flourId, 'Salt', null)],
      '1',
    );

    expect(snapshot.source).toBe('recipe');
    expect(snapshot.status === 'partial' || snapshot.status === 'missing').toBe(
      true,
    );
    expect(snapshot.issues.length).toBeGreaterThan(0);
  });

  it('calculates a catalog food from quantity and unit', () => {
    const snapshot = snapshotFoodNutrition(
      energyFood(flourId, 'Flour', '100'),
      '50',
      'g',
    );

    expect(snapshot).toMatchObject({
      status: 'complete',
      source: 'food',
      issues: [],
    });
    expect(snapshot.nutrients[0]).toMatchObject({
      code: 'ENERC_KCAL',
      amount: 50,
    });
  });

  it('marks a food with no nutrients as missing', () => {
    const snapshot = snapshotFoodNutrition(
      energyFood(flourId, 'Vinegar', null),
      '10',
      'g',
    );

    expect(snapshot.status).toBe('missing');
    expect(snapshot.nutrients).toEqual([]);
    expect(snapshot.issues[0]?.code).toBe('MISSING_NUTRIENTS');
  });

  it('marks free-text entries as missing nutrition', () => {
    expect(snapshotFreeTextNutrition()).toEqual({
      status: 'missing',
      source: 'free-text',
      nutrients: [],
      issues: [
        {
          code: 'MISSING_NUTRITION',
          message: 'Free-text entries have no nutrition data.',
          ingredientId: null,
          foodId: null,
          nutrientCode: null,
        },
      ],
    });
  });
});

function energyFood(
  id: string,
  name: string,
  amountPer100g: string | null,
): FoodRecord {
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
    nutrients:
      amountPer100g === null
        ? []
        : [
            {
              id: `${id}-n`,
              code: 'ENERC_KCAL',
              name: 'Energy',
              unit: 'kcal',
              amountPer100g,
            },
          ],
    portions: [],
    createdAt: '2026-12-24T00:00:00.000Z',
    updatedAt: '2026-12-24T00:00:00.000Z',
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
    unit,
    foodId,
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
    createdById: 'user',
    ownershipScope: 'HOUSEHOLD',
    visibility: 'HOUSEHOLD',
    privacyControllerUserId: 'user',
    sensitivity: 'STANDARD',
    createdAt: new Date('2026-12-24T00:00:00.000Z'),
    updatedAt: new Date('2026-12-24T00:00:00.000Z'),
  };
}
