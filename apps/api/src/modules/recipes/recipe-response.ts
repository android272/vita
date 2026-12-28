import type {
  RecipeIngredientResponse,
  RecipeResponse,
  RecipeSubRecipeResponse,
} from '@vita/types';
import type { RecipePhoto } from '@vita/types';
import type {
  RecipeIngredientRecord,
  RecipeRecord,
  RecipeSubRecipeView,
} from './recipe.js';

/** Kitchen recipe body. `photo` is loaded through FileAssetService. */
export function toRecipeResponse(
  recipe: RecipeRecord,
  photo: RecipePhoto | null,
): RecipeResponse {
  return {
    id: recipe.id,
    householdId: recipe.householdId,
    moduleId: recipe.moduleId,
    title: recipe.title,
    description: recipe.description,
    prepMinutes: recipe.prepMinutes,
    cookMinutes: recipe.cookMinutes,
    extraTimes: recipe.extraTimes.map((extraTime) => ({
      id: extraTime.id,
      position: extraTime.position,
      name: extraTime.name,
      minutes: extraTime.minutes,
    })),
    servings: recipe.servings,
    sourceUrl: recipe.sourceUrl,
    unitSystem: recipe.unitSystem,
    tags: [...recipe.tags],
    photo,
    ingredients: recipe.ingredients.map(toIngredientResponse),
    steps: recipe.steps.map((step) => ({
      id: step.id,
      position: step.position,
      text: step.text,
    })),
    ingredientHeadings: recipe.ingredientHeadings.map((heading) => ({
      id: heading.id,
      position: heading.position,
      beforeIndex: heading.beforeIndex,
      name: heading.name,
    })),
    stepHeadings: recipe.stepHeadings.map((heading) => ({
      id: heading.id,
      position: heading.position,
      beforeIndex: heading.beforeIndex,
      name: heading.name,
    })),
    createdById: recipe.createdById,
    lastCookedAt:
      recipe.lastCookedAt === null ? null : recipe.lastCookedAt.toISOString(),
    createdAt: recipe.createdAt.toISOString(),
    updatedAt: recipe.updatedAt.toISOString(),
  };
}

function toIngredientResponse(
  ingredient: RecipeIngredientRecord,
): RecipeIngredientResponse {
  return {
    id: ingredient.id,
    position: ingredient.position,
    quantity: ingredient.quantity,
    quantityDisplay: ingredient.quantityDisplay,
    quantityFormat: ingredient.quantityFormat,
    quantityNumerator: ingredient.quantityNumerator,
    quantityDenominator: ingredient.quantityDenominator,
    unit: ingredient.unit,
    foodId: ingredient.foodId,
    subRecipeId: ingredient.subRecipeId,
    subRecipe:
      ingredient.subRecipe === undefined || ingredient.subRecipe === null
        ? null
        : toSubRecipeResponse(ingredient.subRecipe),
    name: ingredient.name,
    note: ingredient.note,
  };
}

function toSubRecipeResponse(
  subRecipe: RecipeSubRecipeView,
): RecipeSubRecipeResponse {
  return {
    id: subRecipe.id,
    title: subRecipe.title,
    servings: subRecipe.servings,
    prepMinutes: subRecipe.prepMinutes,
    cookMinutes: subRecipe.cookMinutes,
    extraTimes: subRecipe.extraTimes.map((extraTime) => ({
      id: extraTime.id,
      position: extraTime.position,
      name: extraTime.name,
      minutes: extraTime.minutes,
    })),
    scale: subRecipe.scale,
    ingredients: subRecipe.ingredients.map(toIngredientResponse),
    steps: subRecipe.steps.map((step) => ({
      id: step.id,
      position: step.position,
      text: step.text,
    })),
    ingredientHeadings: subRecipe.ingredientHeadings.map((heading) => ({
      id: heading.id,
      position: heading.position,
      beforeIndex: heading.beforeIndex,
      name: heading.name,
    })),
    stepHeadings: subRecipe.stepHeadings.map((heading) => ({
      id: heading.id,
      position: heading.position,
      beforeIndex: heading.beforeIndex,
      name: heading.name,
    })),
  };
}
