import {
  calculateRecipeNutrition,
  type NutritionCalculationIssue,
  type NutritionCalculationResult,
  type NutritionFoodInput,
  type NutritionIngredientInput,
} from '@vita/core';
import type { FoodRecord, RecipeNutritionResponse } from '@vita/types';
import {
  displayMetadataForFoods,
  presentNutrientCode,
  presentNutrientName,
  presentNutrientUnit,
  sortNutrientTotals,
  warningTierForFoodNutrient,
} from '../../nutrition/nutrient-display.js';
import type { RecipeIngredientRecord, RecipeRecord } from './recipe.js';

/**
 * Nutrition for one recipe.
 *
 * `servingsOverride` replaces the divisor for per-serving values. It does
 * not change ingredient quantities, so per-recipe totals stay the ingredient
 * total. Omitted means the recipe's stored servings.
 * Foods the household can no longer read are omitted. The calculator then
 * reports those lines, and lines with no Food link, as missing.
 */
export function buildRecipeNutrition(
  recipe: RecipeRecord,
  foods: readonly FoodRecord[],
  servingsOverride: string | undefined,
): RecipeNutritionResponse {
  const servings = servingsOverride ?? recipe.servings;
  const result = calculateRecipeNutrition({
    foods: foods.map(toNutritionFood),
    ingredients: recipe.ingredients.map(toNutritionIngredient),
    servings,
  });
  return toResponse(
    recipe,
    foods,
    servings,
    servingsOverride !== undefined,
    result,
  );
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

function toNutritionIngredient(
  ingredient: RecipeIngredientRecord,
): NutritionIngredientInput {
  return {
    id: ingredient.id,
    foodId: ingredient.foodId ?? '',
    quantity: ingredient.quantity,
    unit: ingredient.unit,
    name: ingredient.name,
  };
}

function toResponse(
  recipe: RecipeRecord,
  foods: readonly FoodRecord[],
  servings: string,
  fromQuery: boolean,
  result: NutritionCalculationResult,
): RecipeNutritionResponse {
  const lines = new Map(
    recipe.ingredients.map((ingredient) => [ingredient.id, ingredient]),
  );
  if (result.status !== 'complete' && result.status !== 'partial') {
    throw new Error(
      `Recipe nutrition status "${String(result.status)}" is not supported.`,
    );
  }
  return {
    recipeId: recipe.id,
    storedServings: recipe.servings,
    servings,
    servingsSource: fromQuery ? 'query' : 'stored',
    status: result.status,
    perRecipe: sortNutrientTotals(
      result.perRecipe.map((total) => toTotal(total, foods)),
    ),
    perServing:
      result.perServing === null
        ? null
        : sortNutrientTotals(
            result.perServing.map((total) => toTotal(total, foods)),
          ),
    ingredients: result.ingredients.map((outcome) => {
      const line = lines.get(outcome.ingredientId);
      const name = line?.name ?? '';
      return {
        ingredientId: outcome.ingredientId,
        name,
        quantity: line?.quantity ?? '',
        unit: line?.unit ?? '',
        foodId: line?.foodId ?? outcome.foodId,
        grams: outcome.grams,
        status: outcome.status,
        issues: outcome.issues.map((issue) => presentIssue(issue, line)),
      };
    }),
    issues: result.issues.map((issue) =>
      presentIssue(issue, lineFor(lines, issue.ingredientId)),
    ),
  };
}

function toTotal(
  total: NutritionCalculationResult['perRecipe'][number],
  foods: readonly FoodRecord[],
): RecipeNutritionResponse['perRecipe'][number] {
  if (total.status !== 'complete' && total.status !== 'partial') {
    throw new Error(
      `Recipe nutrient status "${String(total.status)}" is not supported.`,
    );
  }
  const code = presentNutrientCode(total.code);
  const display = displayMetadataForFoods(total.code, foods);
  return {
    code,
    name: presentNutrientName(total.code, total.name),
    unit: presentNutrientUnit(total.code, total.unit),
    amount: total.amount,
    status: total.status,
    excludedIngredientIds: [...total.excludedIngredientIds],
    displayTier: display.displayTier,
    parentCode: display.parentCode,
    displayOrder: display.displayOrder,
  };
}

function lineFor(
  lines: ReadonlyMap<string, RecipeIngredientRecord>,
  ingredientId: string | null,
): RecipeIngredientRecord | undefined {
  if (ingredientId === null) {
    return undefined;
  }
  return lines.get(ingredientId);
}

function presentIssue(
  issue: NutritionCalculationIssue,
  line: RecipeIngredientRecord | undefined,
): RecipeNutritionResponse['issues'][number] {
  const unlinked = line !== undefined && line.foodId === null;
  const message =
    issue.code === 'MISSING_FOOD' && unlinked
      ? `Ingredient "${line.name}" has no Food link, so it was not calculated.`
      : issue.message;
  return {
    code: issue.code,
    message,
    ingredientId: issue.ingredientId,
    ingredientName: line?.name ?? null,
    foodId: unlinked ? null : issue.foodId,
    nutrientCode: issue.nutrientCode,
  };
}
