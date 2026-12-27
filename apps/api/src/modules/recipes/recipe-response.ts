import type { RecipeResponse } from '@vita/types';
import type { RecipePhoto } from '@vita/types';
import type { RecipeRecord } from './recipe.js';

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
    servings: recipe.servings,
    sourceUrl: recipe.sourceUrl,
    unitSystem: recipe.unitSystem,
    tags: [...recipe.tags],
    photo,
    ingredients: recipe.ingredients.map((ingredient) => ({
      id: ingredient.id,
      position: ingredient.position,
      quantity: ingredient.quantity,
      quantityDisplay: ingredient.quantityDisplay,
      quantityFormat: ingredient.quantityFormat,
      quantityNumerator: ingredient.quantityNumerator,
      quantityDenominator: ingredient.quantityDenominator,
      unit: ingredient.unit,
      foodId: ingredient.foodId,
      name: ingredient.name,
      note: ingredient.note,
    })),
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
    createdAt: recipe.createdAt.toISOString(),
    updatedAt: recipe.updatedAt.toISOString(),
  };
}
