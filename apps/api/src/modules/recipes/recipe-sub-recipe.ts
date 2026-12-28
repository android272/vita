import { scaleIngredientAmount } from '@vita/core';
import { RecipeInputError } from './recipe.error.js';
import type {
  RecipeIngredientRecord,
  RecipeRecord,
  RecipeSubRecipeUnit,
  RecipeSubRecipeView,
} from './recipe.js';

export const SUB_RECIPE_UNITS = ['batch', 'serving'] as const;

const UNIT_ALIASES: Readonly<Record<string, RecipeSubRecipeUnit>> = {
  batch: 'batch',
  batches: 'batch',
  serving: 'serving',
  servings: 'serving',
};

const MAX_SUB_RECIPE_DEPTH = 16;

export function isSubRecipeUnit(value: string): value is RecipeSubRecipeUnit {
  return value === 'batch' || value === 'serving';
}

export function canonicalSubRecipeUnit(
  value: string,
): RecipeSubRecipeUnit | null {
  const key = value.trim().toLowerCase();
  return UNIT_ALIASES[key] ?? null;
}

/**
 * Fraction of one full batch. `1` batch is the whole recipe. Servings divide
 * by the sub-recipe's stored servings, so 2 of 4 servings is half a batch.
 */
export function subRecipeScale(
  quantity: string,
  unit: string,
  servings: string,
): string {
  const amount = Number(quantity);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new RecipeInputError(
      'Sub-recipe quantity must be a number greater than zero.',
    );
  }
  if (unit === 'batch') {
    return trimScale(amount);
  }
  if (unit === 'serving') {
    const yieldServings = Number(servings);
    if (!Number.isFinite(yieldServings) || yieldServings <= 0) {
      throw new RecipeInputError(
        'Sub-recipe servings must be a number greater than zero.',
      );
    }
    return trimScale(amount / yieldServings);
  }
  throw new RecipeInputError(
    'A sub-recipe ingredient must use batch or serving.',
  );
}

export function multiplyScale(left: string, right: string): string {
  return trimScale(Number(left) * Number(right));
}

export function scaleIngredientRecord(
  ingredient: RecipeIngredientRecord,
  scale: string,
): RecipeIngredientRecord {
  if (scale === '1') {
    return { ...ingredient };
  }
  const scaled = scaleIngredientAmount({
    display: ingredient.quantityDisplay || ingredient.quantity,
    format: ingredient.quantityFormat,
    numerator: ingredient.quantityNumerator,
    denominator: ingredient.quantityDenominator,
    quantity: ingredient.quantity,
    fromServings: '1',
    toServings: scale,
  });
  return {
    ...ingredient,
    quantity: scaled.quantity,
    quantityDisplay: scaled.display,
    quantityFormat: scaled.format,
    quantityNumerator: scaled.numerator,
    quantityDenominator: scaled.denominator,
  };
}

/** One ingredient line after accessible sub-recipes have been expanded. */
export interface ExpandedRecipeIngredient {
  readonly id: string;
  readonly name: string;
  readonly foodId: string | null;
  readonly quantity: string;
  readonly unit: string;
}

/**
 * Flatten a hydrated recipe into the lines shopping and pantry use.
 * An expanded sub-recipe is replaced by its already scaled ingredients,
 * including nested sub-recipes. The link line itself is omitted. An
 * inaccessible sub-recipe contributes nothing: the stored name is not
 * added as a line, and the linked recipe's ingredients are not included.
 */
export function flattenExpandedIngredients(
  ingredients: readonly RecipeIngredientRecord[],
): ExpandedRecipeIngredient[] {
  const flat: ExpandedRecipeIngredient[] = [];
  for (const ingredient of ingredients) {
    if (ingredient.subRecipeId === null) {
      flat.push({
        id: ingredient.id,
        name: ingredient.name,
        foodId: ingredient.foodId,
        quantity: ingredient.quantity,
        unit: ingredient.unit,
      });
      continue;
    }
    const nested = ingredient.subRecipe;
    if (nested === undefined || nested === null) {
      continue;
    }
    flat.push(...flattenExpandedIngredients(nested.ingredients));
  }
  return flat;
}

export function collectSubRecipeIds(
  recipe: Pick<RecipeRecord, 'ingredients'>,
): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const ingredient of recipe.ingredients) {
    const id = ingredient.subRecipeId;
    if (id === null || seen.has(id)) {
      continue;
    }
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

/**
 * Walk stored sub-recipe links. `parentId` is the recipe being written.
 * A create has no id yet, so a new recipe cannot close a cycle.
 */
export async function assertNoSubRecipeCycle(
  parentId: string | null,
  subRecipeIds: readonly string[],
  loadLinks: (recipeId: string) => Promise<readonly string[]>,
): Promise<void> {
  if (parentId === null) {
    return;
  }
  for (const start of subRecipeIds) {
    if (start === parentId) {
      throw cycleError();
    }
    const visiting = new Set<string>([parentId]);
    await walkCycle(start, parentId, loadLinks, visiting, 0);
  }
}

export function assertSubRecipeDepth(depth: number): void {
  if (depth > MAX_SUB_RECIPE_DEPTH) {
    throw new RecipeInputError(
      'Sub-recipes are nested too deeply to read safely.',
    );
  }
}

export function unavailableSubRecipe(
  ingredient: RecipeIngredientRecord,
): RecipeIngredientRecord {
  return {
    ...ingredient,
    subRecipe: ingredient.subRecipeId === null ? null : null,
  };
}

export function toSubRecipeView(
  recipe: RecipeRecord,
  scale: string,
  ingredients: readonly RecipeIngredientRecord[],
): RecipeSubRecipeView {
  return {
    id: recipe.id,
    title: recipe.title,
    servings: recipe.servings,
    prepMinutes: recipe.prepMinutes,
    cookMinutes: recipe.cookMinutes,
    extraTimes: recipe.extraTimes,
    scale,
    ingredients,
    steps: recipe.steps,
    ingredientHeadings: recipe.ingredientHeadings,
    stepHeadings: recipe.stepHeadings,
  };
}

async function walkCycle(
  currentId: string,
  parentId: string,
  loadLinks: (recipeId: string) => Promise<readonly string[]>,
  visiting: Set<string>,
  depth: number,
): Promise<void> {
  if (currentId === parentId) {
    throw cycleError();
  }
  if (visiting.has(currentId)) {
    return;
  }
  assertSubRecipeDepth(depth);
  visiting.add(currentId);
  const links = await loadLinks(currentId);
  for (const next of links) {
    await walkCycle(next, parentId, loadLinks, visiting, depth + 1);
  }
}

function cycleError(): RecipeInputError {
  return new RecipeInputError(
    'A sub-recipe link cannot include this recipe, directly or through other sub-recipes.',
  );
}

function trimScale(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RecipeInputError(
      'Sub-recipe scale must be a number greater than zero.',
    );
  }
  const text = value.toFixed(6).replace(/\.?0+$/, '');
  return text === '' ? '0' : text;
}
