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
  extraTimes: [],
  createdById: 'cook',
  ownershipScope: 'HOUSEHOLD',
  visibility: 'HOUSEHOLD',
  privacyControllerUserId: 'cook',
  sensitivity: 'STANDARD',
  lastCookedAt: null,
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

    expect(calls).toEqual(['get', 'apply', 'record-cooked', 'food-log']);
    expect(applied.applied).toBe(true);
    expect(applied.foodLogEntry).toMatchObject({
      id: 'log-1',
      userId: 'cook',
      recipeId: 'recipe-1',
    });
  });

  it('deducts expanded sub-recipe ingredients and skips an inaccessible link', async () => {
    const seen: Array<{ name: string; quantity: string; unit: string }> = [];
    const service = new RecipeCookService(
      {
        get: async () => pieWithSubRecipes(),
      } as unknown as RecipeService,
      {
        previewRecipeDeduction: async (
          _householdId: string,
          request: {
            ingredients: Array<{
              name: string;
              quantity: string;
              unit: string;
            }>;
          },
        ) => {
          seen.push(
            ...request.ingredients.map((ingredient) => ({
              name: ingredient.name,
              quantity: ingredient.quantity,
              unit: ingredient.unit,
            })),
          );
          return plan;
        },
      } as unknown as PantryService,
    );

    await service.cook(
      { householdId: 'home' },
      'pie-1',
      { servings: '4', mode: 'preview', createFoodLog: false },
      { userId: 'cook', householdId: 'home' },
    );

    expect(seen).toEqual([
      { name: 'flour', quantity: '0.5', unit: 'cup' },
      { name: 'butter', quantity: '0.25', unit: 'cup' },
      { name: 'filling', quantity: '2', unit: 'cup' },
    ]);
    expect(seen.map((line) => line.name)).not.toContain('Pie crust');
    expect(seen.map((line) => line.name)).not.toContain('Secret crust');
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

function pieWithSubRecipes(): RecipeRecord {
  return {
    ...recipe,
    id: 'pie-1',
    title: 'Pot pie',
    ingredients: [
      {
        id: 'crust-link',
        position: 0,
        quantity: '0.5',
        quantityDisplay: '1/2',
        quantityFormat: 'fraction',
        quantityNumerator: '1',
        quantityDenominator: '2',
        unit: 'batch',
        foodId: null,
        subRecipeId: 'crust',
        name: 'Pie crust',
        note: null,
        subRecipe: {
          id: 'crust',
          title: 'Pie crust',
          servings: '2',
          prepMinutes: null,
          cookMinutes: null,
          scale: '0.5',
          ingredients: [
            {
              id: 'flour',
              position: 0,
              quantity: '0.5',
              quantityDisplay: '1/2',
              quantityFormat: 'fraction',
              quantityNumerator: '1',
              quantityDenominator: '2',
              unit: 'cup',
              foodId: 'food-flour',
              subRecipeId: null,
              subRecipe: null,
              name: 'flour',
              note: null,
            },
            {
              id: 'butter',
              position: 1,
              quantity: '0.25',
              quantityDisplay: '1/4',
              quantityFormat: 'fraction',
              quantityNumerator: '1',
              quantityDenominator: '4',
              unit: 'cup',
              foodId: 'food-butter',
              subRecipeId: null,
              subRecipe: null,
              name: 'butter',
              note: null,
            },
          ],
          steps: [],
          ingredientHeadings: [],
          stepHeadings: [],
          extraTimes: [],
        },
      },
      {
        id: 'filling',
        position: 1,
        quantity: '2',
        quantityDisplay: '2',
        quantityFormat: 'decimal',
        quantityNumerator: '2',
        quantityDenominator: '1',
        unit: 'cup',
        foodId: null,
        subRecipeId: null,
        subRecipe: null,
        name: 'filling',
        note: null,
      },
      {
        id: 'secret-link',
        position: 2,
        quantity: '1',
        quantityDisplay: '1',
        quantityFormat: 'decimal',
        quantityNumerator: '1',
        quantityDenominator: '1',
        unit: 'batch',
        foodId: null,
        subRecipeId: 'secret',
        subRecipe: null,
        name: 'Secret crust',
        note: null,
      },
    ],
  };
}

function recipes(calls: string[]): RecipeService {
  return {
    get: async () => {
      calls.push('get');
      return recipe;
    },
    recordCooked: async () => {
      calls.push('record-cooked');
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
