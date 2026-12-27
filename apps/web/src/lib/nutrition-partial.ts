import type {
  FoodLogTotalsResponse,
  RecipeNutritionResponse,
} from '@vita/core';

/**
 * One quiet note when recipe nutrition has an actionable gap: an ingredient
 * that could not be converted to grams, or that lacked nutrition data.
 */
export function recipePartialNutritionNote(
  nutrition: RecipeNutritionResponse,
): string | null {
  if (nutrition.status !== 'partial') {
    return null;
  }
  const names = actionableIngredientNames(nutrition);
  if (names.length === 0) {
    if (nutrition.issues.length === 0) {
      return null;
    }
    return 'Some ingredients could not be converted to grams or lacked nutrition data, so these totals are incomplete.';
  }
  if (names.length === 1) {
    return `${names[0]} could not be converted to grams or lacked nutrition data, so these totals are incomplete.`;
  }
  if (names.length === 2) {
    return `${names[0]} and ${names[1]} could not be converted to grams or lacked nutrition data, so these totals are incomplete.`;
  }
  return `${names[0]}, ${names[1]}, and ${names.length - 2} more ingredients could not be converted to grams or lacked nutrition data, so these totals are incomplete.`;
}

export function foodLogPartialNutritionNote(
  totals: FoodLogTotalsResponse,
): string | null {
  if (totals.status === 'complete') {
    return null;
  }
  if (totals.status === 'missing') {
    return 'Nutrition is missing for the entries on this day, so these totals are incomplete.';
  }
  const missing = totals.missingEntryIds.length;
  const partial = totals.partialEntryIds.length;
  if (missing > 0 && partial > 0) {
    return 'Some entries have no nutrition data and others could only be partly calculated, so these totals are incomplete.';
  }
  if (missing > 0) {
    return 'Some entries have no nutrition data, so these totals are incomplete.';
  }
  return 'Some foods could not be converted to grams or lacked nutrition data, so these totals are incomplete.';
}

function actionableIngredientNames(
  nutrition: RecipeNutritionResponse,
): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  const add = (name: string | null | undefined): void => {
    const trimmed = name?.trim() ?? '';
    if (trimmed === '') {
      return;
    }
    const key = trimmed.toLowerCase();
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    names.push(trimmed);
  };
  for (const issue of nutrition.issues) {
    add(issue.ingredientName);
  }
  for (const ingredient of nutrition.ingredients) {
    if (ingredient.status === 'calculated') {
      continue;
    }
    add(ingredient.name);
  }
  return names;
}
