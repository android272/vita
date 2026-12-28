import {
  calculateRecipeNutrition,
  type NutritionCalculationIssue,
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
import { subRecipeScale } from './recipe-sub-recipe.js';

/** Nested recipes the viewer can read. Missing ids are treated as unavailable. */
export type NestedRecipeLookup = ReadonlyMap<string, RecipeRecord>;

interface NutrientBucket {
  code: string;
  name: string;
  unit: string;
  amount: number;
  status: 'complete' | 'partial';
  excludedIngredientIds: string[];
}

interface TreeNutrition {
  status: 'complete' | 'partial';
  perRecipe: NutrientBucket[];
  ingredients: RecipeNutritionResponse['ingredients'];
  issues: RecipeNutritionResponse['issues'];
}

/**
 * Nutrition for one recipe.
 *
 * `servingsOverride` replaces the divisor for per-serving values. It does
 * not change ingredient quantities, so per-recipe totals stay the ingredient
 * total. Omitted means the recipe's stored servings.
 * Foods the household can no longer read are omitted. The calculator then
 * reports those lines, and lines with no Food link, as missing.
 * Sub-recipe lines add the nested recipe's nutrients in proportion to the
 * amount used. An inaccessible sub-recipe is left out and marked partial.
 */
export function buildRecipeNutrition(
  recipe: RecipeRecord,
  foods: readonly FoodRecord[],
  servingsOverride: string | undefined,
  nested: NestedRecipeLookup = new Map(),
): RecipeNutritionResponse {
  const servings = servingsOverride ?? recipe.servings;
  const tree = calculateTree(recipe, foods, nested, new Set([recipe.id]));
  const divisor = Number(servings);
  const perServing =
    !Number.isFinite(divisor) || divisor <= 0
      ? null
      : tree.perRecipe.map((total) => ({
          ...total,
          amount: total.amount / divisor,
        }));
  return {
    recipeId: recipe.id,
    storedServings: recipe.servings,
    servings,
    servingsSource: servingsOverride !== undefined ? 'query' : 'stored',
    status: tree.status,
    perRecipe: sortNutrientTotals(
      tree.perRecipe.map((total) => toTotal(total, foods)),
    ),
    perServing:
      perServing === null
        ? null
        : sortNutrientTotals(perServing.map((total) => toTotal(total, foods))),
    ingredients: tree.ingredients,
    issues: tree.issues,
  };
}

export function collectRecipeFoodIds(
  recipe: RecipeRecord,
  nested: NestedRecipeLookup,
  seen: Set<string> = new Set(),
): string[] {
  const ids: string[] = [];
  if (seen.has(recipe.id)) {
    return ids;
  }
  seen.add(recipe.id);
  for (const ingredient of recipe.ingredients) {
    if (ingredient.foodId !== null) {
      ids.push(ingredient.foodId);
    }
    if (ingredient.subRecipeId === null) {
      continue;
    }
    const child = nested.get(ingredient.subRecipeId);
    if (child !== undefined) {
      ids.push(...collectRecipeFoodIds(child, nested, seen));
    }
  }
  return ids;
}

function calculateTree(
  recipe: RecipeRecord,
  foods: readonly FoodRecord[],
  nested: NestedRecipeLookup,
  visiting: Set<string>,
): TreeNutrition {
  const foodLines = recipe.ingredients.filter(
    (ingredient) => ingredient.subRecipeId === null,
  );
  const foodResult = calculateRecipeNutrition({
    foods: foods.map(toNutritionFood),
    ingredients: foodLines.map(toNutritionIngredient),
    servings: recipe.servings,
  });
  const lines = new Map(
    recipe.ingredients.map((ingredient) => [ingredient.id, ingredient]),
  );
  const totals = new Map<string, NutrientBucket>();
  for (const total of foodResult.perRecipe) {
    totals.set(total.code, {
      code: total.code,
      name: total.name,
      unit: total.unit,
      amount: total.amount,
      status: total.status === 'complete' ? 'complete' : 'partial',
      excludedIngredientIds: [...total.excludedIngredientIds],
    });
  }
  const foodOutcomes = new Map(
    foodResult.ingredients.map((outcome) => [outcome.ingredientId, outcome]),
  );
  const ingredients: RecipeNutritionResponse['ingredients'] = [];
  const issues: RecipeNutritionResponse['issues'] = foodResult.issues.map(
    (issue) => presentIssue(issue, lineFor(lines, issue.ingredientId)),
  );
  let partial = foodResult.status !== 'complete';

  for (const ingredient of recipe.ingredients) {
    if (ingredient.subRecipeId === null) {
      const outcome = foodOutcomes.get(ingredient.id);
      ingredients.push({
        ingredientId: ingredient.id,
        name: ingredient.name,
        quantity: ingredient.quantity,
        unit: ingredient.unit,
        foodId: ingredient.foodId,
        grams: outcome?.grams ?? null,
        status: outcome?.status ?? 'uncalculated',
        issues: (outcome?.issues ?? []).map((issue) =>
          presentIssue(issue, ingredient),
        ),
      });
      continue;
    }
    const nestedLine = nestedSubRecipeNutrition(
      ingredient,
      foods,
      nested,
      visiting,
    );
    ingredients.push(nestedLine.ingredient);
    issues.push(...nestedLine.issues);
    if (nestedLine.status !== 'calculated') {
      partial = true;
    }
    addScaledTotals(
      totals,
      nestedLine.perRecipe,
      nestedLine.scale,
      ingredient.id,
      nestedLine.status !== 'calculated',
    );
  }

  return {
    status: partial || issues.length > 0 ? 'partial' : 'complete',
    perRecipe: [...totals.values()],
    ingredients,
    issues,
  };
}

function nestedSubRecipeNutrition(
  ingredient: RecipeIngredientRecord,
  foods: readonly FoodRecord[],
  nested: NestedRecipeLookup,
  visiting: Set<string>,
): {
  scale: number;
  status: 'calculated' | 'partial' | 'uncalculated';
  perRecipe: NutrientBucket[];
  ingredient: RecipeNutritionResponse['ingredients'][number];
  issues: RecipeNutritionResponse['issues'];
} {
  const subRecipeId = ingredient.subRecipeId;
  const child = subRecipeId === null ? undefined : nested.get(subRecipeId);
  if (
    subRecipeId === null ||
    child === undefined ||
    visiting.has(subRecipeId)
  ) {
    const issue = unavailableIssue(ingredient);
    return {
      scale: 0,
      status: 'uncalculated',
      perRecipe: [],
      ingredient: {
        ingredientId: ingredient.id,
        name: ingredient.name,
        quantity: ingredient.quantity,
        unit: ingredient.unit,
        foodId: null,
        grams: null,
        status: 'uncalculated',
        issues: [issue],
      },
      issues: [issue],
    };
  }
  const scale = Number(
    subRecipeScale(ingredient.quantity, ingredient.unit, child.servings),
  );
  visiting.add(subRecipeId);
  const nestedResult = calculateTree(child, foods, nested, visiting);
  visiting.delete(subRecipeId);
  const status =
    nestedResult.status === 'complete'
      ? 'calculated'
      : nestedResult.perRecipe.length === 0
        ? 'uncalculated'
        : 'partial';
  const remappedIssues = nestedResult.issues.map((issue) => ({
    ...issue,
    ingredientId: ingredient.id,
    ingredientName: ingredient.name,
  }));
  if (status !== 'calculated' && remappedIssues.length === 0) {
    remappedIssues.push({
      code: 'MISSING_NUTRITION',
      message: `Sub-recipe "${ingredient.name}" nutrition is incomplete.`,
      ingredientId: ingredient.id,
      ingredientName: ingredient.name,
      foodId: null,
      nutrientCode: null,
    });
  }
  return {
    scale: Number.isFinite(scale) ? scale : 0,
    status,
    perRecipe: nestedResult.perRecipe,
    ingredient: {
      ingredientId: ingredient.id,
      name: ingredient.name,
      quantity: ingredient.quantity,
      unit: ingredient.unit,
      foodId: null,
      grams: null,
      status,
      issues: remappedIssues,
    },
    issues: remappedIssues,
  };
}

function addScaledTotals(
  totals: Map<string, NutrientBucket>,
  nested: readonly NutrientBucket[],
  scale: number,
  parentIngredientId: string,
  nestedPartial: boolean,
): void {
  for (const total of nested) {
    const existing = totals.get(total.code);
    const amount = total.amount * scale;
    if (existing === undefined) {
      totals.set(total.code, {
        code: total.code,
        name: total.name,
        unit: total.unit,
        amount,
        status:
          nestedPartial || total.status !== 'complete' ? 'partial' : 'complete',
        excludedIngredientIds:
          nestedPartial || total.status !== 'complete'
            ? [parentIngredientId]
            : [],
      });
      continue;
    }
    existing.amount += amount;
    if (nestedPartial || total.status !== 'complete') {
      existing.status = 'partial';
      if (!existing.excludedIngredientIds.includes(parentIngredientId)) {
        existing.excludedIngredientIds.push(parentIngredientId);
      }
    }
  }
  if (nestedPartial) {
    for (const existing of totals.values()) {
      existing.status = 'partial';
      if (!existing.excludedIngredientIds.includes(parentIngredientId)) {
        existing.excludedIngredientIds.push(parentIngredientId);
      }
    }
  }
}

function unavailableIssue(
  ingredient: RecipeIngredientRecord,
): RecipeNutritionResponse['issues'][number] {
  return {
    code: 'MISSING_FOOD',
    message: `Sub-recipe "${ingredient.name}" is unavailable, so its nutrition was not included.`,
    ingredientId: ingredient.id,
    ingredientName: ingredient.name,
    foodId: null,
    nutrientCode: null,
  };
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

function toTotal(
  total: NutrientBucket,
  foods: readonly FoodRecord[],
): RecipeNutritionResponse['perRecipe'][number] {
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
  const unlinked =
    line !== undefined && line.foodId === null && line.subRecipeId === null;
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
