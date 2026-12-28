import {
  calculateRecipeNutrition,
  type NutritionCalculationResult,
  type NutritionFoodInput,
} from '@vita/core';
import {
  buildRecipeNutrition,
  type NestedRecipeLookup,
} from '../recipes/recipe-nutrition.js';
import type {
  FoodLogNutritionIssue,
  FoodLogNutritionSnapshot,
  FoodLogNutrientTotal,
  FoodRecord,
} from '@vita/types';
import {
  displayMetadataForFoods,
  presentNutrientCode,
  presentNutrientName,
  presentNutrientUnit,
  sortNutrientTotals,
  warningTierForFoodNutrient,
} from '../../nutrition/nutrient-display.js';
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
export function snapshotRecipeNutritionFromTotals(
  nutrition: {
    storedServings: string;
    status: 'complete' | 'partial';
    perRecipe: readonly {
      code: string;
      name: string;
      unit: string;
      amount: number;
      status: 'complete' | 'partial';
      displayTier: FoodLogNutrientTotal['displayTier'];
      parentCode: string | null;
      displayOrder: number;
    }[];
    issues: readonly FoodLogNutritionIssue[];
  },
  loggedServings: string,
): FoodLogNutritionSnapshot {
  const scale = servingScale(loggedServings, nutrition.storedServings);
  const nutrients = nutrition.perRecipe.map((total) => ({
    code: total.code,
    name: total.name,
    unit: total.unit,
    amount: total.amount * scale,
    status: total.status,
    displayTier: total.displayTier,
    parentCode: total.parentCode,
    displayOrder: total.displayOrder,
  }));
  const issues = nutrition.issues.map((issue) => ({
    code: issue.code,
    message: issue.message,
    ingredientId: issue.ingredientId,
    foodId: issue.foodId,
    nutrientCode: issue.nutrientCode,
  }));
  if (nutrition.status === 'complete' && nutrients.length > 0) {
    return { status: 'complete', source: 'recipe', nutrients, issues };
  }
  if (nutrients.length === 0) {
    return {
      status: 'missing',
      source: 'recipe',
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
  return { status: 'partial', source: 'recipe', nutrients, issues };
}

export function snapshotRecipeNutrition(
  recipe: RecipeRecord,
  foods: readonly FoodRecord[],
  loggedServings: string,
  nested: NestedRecipeLookup = new Map(),
): FoodLogNutritionSnapshot {
  const nutrition = buildRecipeNutrition(recipe, foods, undefined, nested);
  const scale = servingScale(loggedServings, recipe.servings);
  const nutrients = nutrition.perRecipe.map((total) => ({
    code: total.code,
    name: total.name,
    unit: total.unit,
    amount: total.amount * scale,
    status: total.status,
    displayTier: total.displayTier,
    parentCode: total.parentCode,
    displayOrder: total.displayOrder,
  }));
  const issues = nutrition.issues.map((issue) => ({
    code: issue.code,
    message: issue.message,
    ingredientId: issue.ingredientId,
    foodId: issue.foodId,
    nutrientCode: issue.nutrientCode,
  }));
  if (nutrition.status === 'complete' && nutrients.length > 0) {
    return { status: 'complete', source: 'recipe', nutrients, issues };
  }
  if (nutrients.length === 0) {
    return {
      status: 'missing',
      source: 'recipe',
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
  return { status: 'partial', source: 'recipe', nutrients, issues };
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
        name: food.name,
      },
    ],
    servings: 1,
  });
  return fromCalculation('food', result, 1, [food], null);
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
  foods: readonly FoodRecord[],
  recipe: RecipeRecord | null,
): FoodLogNutritionSnapshot {
  const nutrients = sortNutrientTotals(
    result.perRecipe.map((total) => scaleNutrient(total, scale, foods)),
  );
  const issues = result.issues.map((issue) => toIssue(issue, recipe, foods));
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
  foods: readonly FoodRecord[],
): FoodLogNutrientTotal {
  const display = displayMetadataForFoods(total.code, foods);
  return {
    code: presentNutrientCode(total.code),
    name: presentNutrientName(total.code, total.name),
    unit: presentNutrientUnit(total.code, total.unit),
    amount: total.amount * scale,
    status: total.status,
    displayTier: display.displayTier,
    parentCode: display.parentCode,
    displayOrder: display.displayOrder,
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
      displayTier: warningTierForFoodNutrient(nutrient),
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

function toIssue(
  issue: NutritionCalculationResult['issues'][number],
  recipe: RecipeRecord | null,
  foods: readonly FoodRecord[],
): FoodLogNutritionIssue {
  const ingredientName =
    recipe?.ingredients.find((line) => line.id === issue.ingredientId)?.name ??
    foods.find((food) => food.id === issue.foodId)?.name ??
    null;
  const unlinked =
    recipe !== null &&
    issue.code === 'MISSING_FOOD' &&
    recipe.ingredients.some(
      (line) => line.id === issue.ingredientId && line.foodId === null,
    );
  return {
    code: issue.code,
    message:
      unlinked && ingredientName !== null
        ? `Ingredient "${ingredientName}" has no Food link, so it was not calculated.`
        : issue.message,
    ingredientId: issue.ingredientId,
    foodId: issue.foodId,
    nutrientCode: issue.nutrientCode,
  };
}
