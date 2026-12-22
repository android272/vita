import type { FileAssetStatus } from './file-asset.js';

/**
 * Photo on a recipe response.
 * `contentUrl` and `thumbnailUrl` are Core file routes. They require the
 * session cookie. Storage keys are not included.
 */
export interface RecipePhoto {
  id: string;
  mimeType: string | null;
  byteSize: number | null;
  status: FileAssetStatus;
  hasThumbnail: boolean;
  contentUrl: string;
  thumbnailUrl: string | null;
}

export interface RecipeIngredientResponse {
  id: string;
  position: number;
  quantity: string;
  unit: string;
  foodId: string | null;
  name: string;
  note: string | null;
}

export interface RecipeStepResponse {
  id: string;
  position: number;
  text: string;
}

/**
 * `GET /recipes/:id`, and the body of create, update, photo attach, and
 * photo remove. `photo` is null when the recipe has no photo.
 * `householdId` is the session household. `moduleId` is `recipes` for
 * kitchen responses.
 */
export interface RecipeResponse {
  id: string;
  householdId: string;
  moduleId: string;
  title: string;
  description: string | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  servings: string;
  sourceUrl: string | null;
  unitSystem: 'IMPERIAL' | 'METRIC' | null;
  tags: string[];
  photo: RecipePhoto | null;
  ingredients: RecipeIngredientResponse[];
  steps: RecipeStepResponse[];
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}

/** `GET /recipes`. */
export interface RecipeListResponse {
  recipes: RecipeResponse[];
}

/** One ingredient on `POST /recipes` and `PATCH /recipes/:id`. */
export interface RecipeIngredientInput {
  quantity: string;
  unit: string;
  foodId: string | null;
  name: string;
  note: string | null;
}

/** One step on `POST /recipes` and `PATCH /recipes/:id`. */
export interface RecipeStepInput {
  text: string;
}

/**
 * Body of `POST /recipes` and `PATCH /recipes/:id`.
 * `unitSystem` null inherits the module, then the instance.
 * The session household owns the row, so this body has no household id.
 */
export interface RecipeWriteInput {
  title: string;
  description: string | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  servings: string;
  sourceUrl: string | null;
  unitSystem: 'IMPERIAL' | 'METRIC' | null;
  tags: string[];
  ingredients: RecipeIngredientInput[];
  steps: RecipeStepInput[];
}

/** Where the servings divisor for `GET /recipes/:id/nutrition` came from. */
export const RECIPE_NUTRITION_SERVINGS_SOURCES = ['stored', 'query'] as const;

export type RecipeNutritionServingsSource =
  (typeof RECIPE_NUTRITION_SERVINGS_SOURCES)[number];

export const RECIPE_NUTRITION_STATUSES = ['complete', 'partial'] as const;

export type RecipeNutritionStatus = (typeof RECIPE_NUTRITION_STATUSES)[number];

export const RECIPE_NUTRITION_INGREDIENT_STATUSES = [
  'calculated',
  'partial',
  'uncalculated',
] as const;

export type RecipeNutritionIngredientStatus =
  (typeof RECIPE_NUTRITION_INGREDIENT_STATUSES)[number];

/**
 * One ingredient or nutrient the calculation could not use.
 * `code` matches `NutritionIssueCode` in `@vita/core`.
 */
export interface RecipeNutritionIssue {
  code: string;
  message: string;
  ingredientId: string | null;
  ingredientName: string | null;
  foodId: string | null;
  nutrientCode: string | null;
}

/**
 * One nutrient summed across the ingredients that had a usable amount.
 * `amount` is the binary64 value from `calculateRecipeNutrition`, not rounded.
 * `partial` means at least one ingredient was left out of `amount`.
 */
export interface RecipeNutrientTotal {
  code: string;
  name: string;
  unit: string;
  amount: number;
  status: RecipeNutritionStatus;
  excludedIngredientIds: string[];
}

/** One recipe line in a nutrition response, including lines that were not used. */
export interface RecipeNutritionIngredient {
  ingredientId: string;
  name: string;
  quantity: string;
  unit: string;
  foodId: string | null;
  /** Grams used for this line. Null when the line was not calculated. */
  grams: number | null;
  status: RecipeNutritionIngredientStatus;
  issues: RecipeNutritionIssue[];
}

/**
 * `GET /recipes/:id/nutrition`.
 * `servings` is the divisor for `perServing`. `storedServings` is the value
 * on the recipe. A `servings` query sets `servingsSource` to `query` and
 * does not change the recipe, its ingredient quantities, or `perRecipe`.
 * `perServing` is `perRecipe` divided by `servings`.
 */
export interface RecipeNutritionResponse {
  recipeId: string;
  storedServings: string;
  servings: string;
  servingsSource: RecipeNutritionServingsSource;
  status: RecipeNutritionStatus;
  perRecipe: RecipeNutrientTotal[];
  perServing: RecipeNutrientTotal[] | null;
  ingredients: RecipeNutritionIngredient[];
  issues: RecipeNutritionIssue[];
}
