import { describe, expect, it } from 'vitest';
import type { FoodLogService } from '../food-log/food-log.service.js';
import type { PantryService } from '../pantry/pantry.service.js';
import type { RecipeDeductionPlan } from '../pantry/pantry-recipe-deduction.js';
import { RecipeCookService } from './recipe-cook.service.js';
import { RecipeInputError } from './recipe.error.js';
import type { RecipeRecord } from './recipe.js';
import type { RecipeService } from './recipe.service.js';

const recipe: RecipeRecord = {
  id: 'recipe-1',
  householdId: 'home',
  moduleId: 'recipes',
  title: 'Soup',
  description: null,
  prepMinutes: null,
  cookMinutes: null,
  servings: '4',
  sourceUrl: null,
  unitSystem: null,
  tags: [],
  photoFileAssetId: null,
  ingredients: [
    {
      id: 'ing-1',
      position: 0,
      quantity: '2',
      quantityDisplay: '2',
      quantityFormat: 'decimal',
      quantityNumerator: '2',
      quantityDenominator: '1',
      unit: 'cup',
      foodId: 'food-1',
      subRecipeId: null,
      name: 'broth',
      note: null,
    },
  ],
  steps: [],
  ingredientHeadings: [],
  stepHeadings: [],
  createdById: 'cook',
  ownershipScope: 'HOUSEHOLD',
  visibility: 'HOUSEHOLD',
  privacyControllerUserId: 'cook',
  sensitivity: 'STANDARD',
  createdAt: new Date('2026-12-01T00:00:00.000Z'),
  updatedAt: new Date('2026-12-01T00:00:00.000Z'),
};

const plan: RecipeDeductionPlan = {
  moduleId: 'recipes',
  servings: '2',
  recipeServings: '4',
  deductions: [
    {
      ingredientId: 'ing-1',
      name: 'broth',
      foodId: 'food-1',
      requestedQuantity: '1',
      requestedUnit: 'cup',
      drawn: [
        {
          itemId: 'item-1',
          locationId: 'fridge',
          locationName: 'Fridge',
          quantity: '1',
          unit: 'cup',
          requestedQuantity: '1',
          requestedUnit: 'cup',
        },
      ],
    },
  ],
  issues: [],
  draws: [],
};

describe('RecipeCookService', () => {
  it('previews through the pantry service and does not write a Food Log row', async () => {
    const calls: string[] = [];
    const service = new RecipeCookService(
      recipes(calls),
      pantry(calls),
      foodLog(calls),
    );

    const preview = await service.cook(
      { householdId: 'home' },
      'recipe-1',
      { servings: '2', mode: 'preview', createFoodLog: false },
      { userId: 'cook', householdId: 'home' },
    );

    expect(calls).toEqual(['get', 'preview']);
    expect(preview).toMatchObject({
      applied: false,
      mode: 'preview',
      foodLogEntry: null,
    });
  });

  it('applies pantry deductions and creates a Personal Food Log entry', async () => {
    const calls: string[] = [];
    const service = new RecipeCookService(
      recipes(calls),
      pantry(calls),
      foodLog(calls),
    );

    const applied = await service.cook(
      { householdId: 'home', moduleId: 'recipes' },
      'recipe-1',
      { servings: '2', mode: 'apply', createFoodLog: true },
      { userId: 'cook', householdId: 'home' },
    );

    expect(calls).toEqual(['get', 'apply', 'food-log']);
    expect(applied.applied).toBe(true);
    expect(applied.foodLogEntry).toMatchObject({
      id: 'log-1',
      userId: 'cook',
      recipeId: 'recipe-1',
    });
  });

  it('refuses a Food Log entry on preview', async () => {
    const service = new RecipeCookService(recipes([]), pantry([]), foodLog([]));
    await expect(
      service.cook(
        { householdId: 'home' },
        'recipe-1',
        { servings: '2', mode: 'preview', createFoodLog: true },
        { userId: 'cook', householdId: 'home' },
      ),
    ).rejects.toBeInstanceOf(RecipeInputError);
  });
});

function recipes(calls: string[]): RecipeService {
  return {
    get: async () => {
      calls.push('get');
      return recipe;
    },
  } as unknown as RecipeService;
}

function pantry(calls: string[]): PantryService {
  return {
    previewRecipeDeduction: async (
      _householdId: string,
      request: { moduleId: string },
    ) => {
      calls.push('preview');
      expect(request.moduleId).toBe('recipes');
      return plan;
    },
    applyRecipeDeduction: async (
      _householdId: string,
      request: { moduleId: string },
    ) => {
      calls.push('apply');
      expect(request.moduleId).toBe('recipes');
      return plan;
    },
  } as unknown as PantryService;
}

function foodLog(calls: string[]): FoodLogService {
  return {
    create: async (
      _householdId: string,
      draft: { userId: string; recipeId: string | null },
    ) => {
      calls.push('food-log');
      expect(draft.userId).toBe('cook');
      return {
        id: 'log-1',
        userId: draft.userId,
        recipeId: draft.recipeId,
        servings: '2',
        title: 'Soup',
      };
    },
  } as unknown as FoodLogService;
}
