import {
  RECIPES_MODULE_ID,
  type RecipeScope,
  type RecipeScopeInput,
} from './recipe.js';

/**
 * Household comes from the session. `moduleId` defaults to the kitchen book.
 * An empty id is a programming error, not a client validation failure.
 */
export function resolveRecipeScope(input: RecipeScopeInput): RecipeScope {
  const householdId = input.householdId.trim();
  if (householdId === '') {
    throw new Error('Recipe household id is empty.');
  }
  const moduleId = (input.moduleId ?? RECIPES_MODULE_ID).trim();
  if (moduleId === '') {
    throw new Error('Recipe module id is empty.');
  }
  return { householdId, moduleId };
}
