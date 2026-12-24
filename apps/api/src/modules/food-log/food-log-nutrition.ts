import {
  calculateRecipeNutrition,
  type NutritionCalculationResult,
  type NutritionFoodInput,
  type NutritionIngredientInput,
} from '@vita/core';
import type {
  FoodLogNutritionIssue,
  FoodLogNutritionSnapshot,
  FoodLogNutrientTotal,
  FoodRecord,
} from '@vita/types';
import type { RecipeRecord } from '../recipes/recipe.js';

const FREE_TEXT_ISSUE: FoodLogNutritionIssue = {
  code: 'MISSING_NUTRITION',
  message: 'Free-text entries have no nutrition data.',
  ingredientId: null,
  foodId: null,
  nutrientCode: null,
};

/**
 * Nutrition snapshot for one food log entry.
 * Recipe logs scale the recipe calculation by logged servings.
 * Food logs treat the catalog item as one ingredient.
 * Free-text logs have no catalog link, so nutrition is missing.
 */
export function snapshotRecipeNutrition(
  recipe: RecipeRecord,
  foods: readonly FoodRecord[],
  loggedServings: string,
): FoodLogNutritionSnapshot {
  const result = calculateRecipeNutrition({
    foods: foods.map(toNutritionFood),
    ingredients: recipe.ingredients.map(toNutritionIngredient),
    servings: recipe.servings,
  });
  const scale = servingScale(loggedServings, recipe.servings);
  return fromCalculation('recipe', result, scale);
}

export function snapshotFoodNutrition(
  food: FoodRecord,
  quantity: string,
  unit: string,
): FoodLogNutritionSnapshot {
  const result = calculateRecipeNutrition({
    foods: [toNutritionFood(food)],
    ingredients: [
      {
        id: food.id,
        foodId: food.id,
        quantity,
        unit,
      },
    ],
    servings: 1,
  });
  return fromCalculation('food', result, 1);
}

export function snapshotFreeTextNutrition(): FoodLogNutritionSnapshot {
  return {
    status: 'missing',
    source: 'free-text',
    nutrients: [],
    issues: [FREE_TEXT_ISSUE],
  };
}

function fromCalculation(
  source: 'recipe' | 'food',
  result: NutritionCalculationResult,
  scale: number,
): FoodLogNutritionSnapshot {
  const nutrients = result.perRecipe.map((total) =>
    scaleNutrient(total, scale),
  );
  const issues = result.issues.map(toIssue);
  if (result.status === 'complete' && nutrients.length > 0) {
    return { status: 'complete', source, nutrients, issues };
  }
  if (nutrients.length === 0) {
    return {
      status: 'missing',
      source,
      nutrients,
      issues:
        issues.length > 0
          ? issues
          : [
              {
                code: 'MISSING_NUTRITION',
                message: 'Nutrition could not be calculated for this entry.',
                ingredientId: null,
                foodId: null,
                nutrientCode: null,
              },
            ],
    };
  }
  return { status: 'partial', source, nutrients, issues };
}

function scaleNutrient(
  total: NutritionCalculationResult['perRecipe'][number],
  scale: number,
): FoodLogNutrientTotal {
  return {
    code: total.code,
    name: total.name,
    unit: total.unit,
    amount: total.amount * scale,
    status: total.status,
  };
}

function servingScale(loggedServings: string, recipeServings: string): number {
  const logged = Number(loggedServings);
  const stored = Number(recipeServings);
  if (
    !Number.isFinite(logged) ||
    logged <= 0 ||
    !Number.isFinite(stored) ||
    stored <= 0
  ) {
    return 0;
  }
  return logged / stored;
}

function toNutritionFood(food: FoodRecord): NutritionFoodInput {
  return {
    id: food.id,
    name: food.name,
    nutrients: food.nutrients.map((nutrient) => ({
      code: nutrient.code,
      name: nutrient.name,
      unit: nutrient.unit,
      amountPer100g: nutrient.amountPer100g,
    })),
    portions: food.portions.map((portion) => ({
      id: portion.id,
      description: portion.description,
      gramWeight: portion.gramWeight,
      volumeAmount: portion.volumeAmount,
      volumeUnit: portion.volumeUnit,
    })),
  };
}

function toNutritionIngredient(
  ingredient: RecipeRecord['ingredients'][number],
): NutritionIngredientInput {
  return {
    id: ingredient.id,
    foodId: ingredient.foodId ?? '',
    quantity: ingredient.quantity,
    unit: ingredient.unit,
  };
}

function toIssue(
  issue: NutritionCalculationResult['issues'][number],
): FoodLogNutritionIssue {
  return {
    code: issue.code,
    message: issue.message,
    ingredientId: issue.ingredientId,
    foodId: issue.foodId,
    nutrientCode: issue.nutrientCode,
  };
}
