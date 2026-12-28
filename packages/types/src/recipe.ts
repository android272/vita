import type { FileAssetStatus } from './file-asset.js';
import type { NutrientDisplayTier } from './nutrient.js';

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

export const RECIPE_QUANTITY_FORMATS = ['fraction', 'decimal'] as const;

export type RecipeQuantityFormat = (typeof RECIPE_QUANTITY_FORMATS)[number];

/** Units allowed on a sub-recipe ingredient. Measured units are out of scope. */
export const RECIPE_SUB_RECIPE_UNITS = ['batch', 'serving'] as const;

export type RecipeSubRecipeUnit = (typeof RECIPE_SUB_RECIPE_UNITS)[number];

/**
 * Sub-recipe data fetched with a parent recipe.
 * Ingredient quantities are scaled to the amount used. `prepMinutes` and
 * `cookMinutes` are the sub-recipe's stored times and are not scaled.
 */
export interface RecipeSubRecipeResponse {
  id: string;
  title: string;
  servings: string;
  prepMinutes: number | null;
  cookMinutes: number | null;
  /** Named times beyond prep and cook. Empty when the sub-recipe has none. */
  extraTimes: RecipeExtraTimeResponse[];
  /** Fraction of one full batch contributed by this use. */
  scale: string;
  ingredients: RecipeIngredientResponse[];
  steps: RecipeStepResponse[];
  ingredientHeadings: RecipeHeadingResponse[];
  stepHeadings: RecipeHeadingResponse[];
}

export interface RecipeIngredientResponse {
  id: string;
  position: number;
  /** Decimal used for nutrition and pantry math. */
  quantity: string;
  /** Normalized ASCII amount as entered: `1/3`, `1 1/2`, or `0.5`. */
  quantityDisplay: string;
  quantityFormat: RecipeQuantityFormat;
  quantityNumerator: string;
  quantityDenominator: string;
  unit: string;
  foodId: string | null;
  /** Linked recipe used as an ingredient. Null for a food or free-text line. */
  subRecipeId?: string | null;
  /**
   * Fetched sub-recipe, scaled to the amount used.
   * Null when the line is not a sub-recipe, the list omitted expansion, or
   * the viewer cannot read the linked recipe.
   */
  subRecipe?: RecipeSubRecipeResponse | null;
  name: string;
  note: string | null;
}

export interface RecipeStepResponse {
  id: string;
  position: number;
  text: string;
}

/**
 * Organizational heading in an ingredient or step list.
 * `beforeIndex` is the row position the heading sits in front of.
 * A heading at the end of the list uses the current row count.
 */
export interface RecipeHeadingResponse {
  id: string;
  position: number;
  beforeIndex: number;
  name: string;
}

/** One named extra time on a recipe response. */
export interface RecipeExtraTimeResponse {
  id: string;
  position: number;
  name: string;
  minutes: number;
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
  /** Named times beyond prep and cook, in stored order. Empty when none. */
  extraTimes: RecipeExtraTimeResponse[];
  servings: string;
  sourceUrl: string | null;
  unitSystem: 'IMPERIAL' | 'METRIC' | null;
  tags: string[];
  photo: RecipePhoto | null;
  ingredients: RecipeIngredientResponse[];
  steps: RecipeStepResponse[];
  ingredientHeadings: RecipeHeadingResponse[];
  stepHeadings: RecipeHeadingResponse[];
  createdById: string | null;
  /**
   * When the recipe was last cooked, as an ISO-8601 timestamp.
   * Null when no cook has been recorded. This is stored on the recipe,
   * not derived from Meal Plan or Food Log entries.
   */
  lastCookedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** `GET /recipes`. */
export interface RecipeListResponse {
  recipes: RecipeResponse[];
}

/** One ingredient on `POST /recipes` and `PATCH /recipes/:id`. */
export interface RecipeIngredientInput {
  /**
   * Decimal, or a kitchen amount such as `1/3` or `1 1/2`.
   * The API stores the decimal, format, and exact rational.
   */
  quantity: string;
  unit: string;
  foodId: string | null;
  /** When set, this line uses another recipe. `foodId` must be null. */
  subRecipeId?: string | null;
  name: string;
  note: string | null;
}

/** One step on `POST /recipes` and `PATCH /recipes/:id`. */
export interface RecipeStepInput {
  text: string;
}

/** One group heading on `POST /recipes` and `PATCH /recipes/:id`. */
export interface RecipeHeadingInput {
  name: string;
  beforeIndex: number;
}

/** One named extra time on `POST /recipes` and `PATCH /recipes/:id`. */
export interface RecipeExtraTimeInput {
  name: string;
  minutes: number;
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
  extraTimes?: RecipeExtraTimeInput[];
  servings: string;
  sourceUrl: string | null;
  unitSystem: 'IMPERIAL' | 'METRIC' | null;
  tags: string[];
  ingredients: RecipeIngredientInput[];
  steps: RecipeStepInput[];
  ingredientHeadings?: RecipeHeadingInput[];
  stepHeadings?: RecipeHeadingInput[];
}

/**
 * Body of `POST /recipes/:id/cooked`.
 * `cookedAt` defaults to the current time. A supplied value must be a past
 * or current ISO-8601 timestamp. Recording a cook does not deduct pantry
 * stock or create a Food Log entry.
 */
export interface RecipeRecordCookedRequest {
  cookedAt?: string;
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
  displayTier: NutrientDisplayTier;
  parentCode: string | null;
  displayOrder: number;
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

export const RECIPE_COOK_MODES = ['preview', 'apply'] as const;

export type RecipeCookMode = (typeof RECIPE_COOK_MODES)[number];

export const RECIPE_COOK_ISSUE_CODES = [
  'NO_FOOD_LINK',
  'NOT_IN_PANTRY',
  'INSUFFICIENT_STOCK',
  'INCOMPATIBLE_UNITS',
] as const;

export type RecipeCookIssueCode = (typeof RECIPE_COOK_ISSUE_CODES)[number];

/**
 * One planned pantry draw for a cooked ingredient.
 * `quantity` is in that row's stored unit. Locations are listed in draw order.
 */
export interface RecipeCookDrawResponse {
  itemId: string;
  locationId: string;
  locationName: string;
  quantity: string;
  unit: string;
  requestedQuantity: string;
  requestedUnit: string;
}

/** One ingredient the cook can deduct, with every location it draws from. */
export interface RecipeCookDeductionResponse {
  ingredientId: string;
  name: string;
  foodId: string;
  requestedQuantity: string;
  requestedUnit: string;
  drawn: RecipeCookDrawResponse[];
}

/**
 * An ingredient the cook cannot deduct.
 * These lines are reported. They are never dropped from the response.
 */
export interface RecipeCookIssueResponse {
  code: RecipeCookIssueCode;
  message: string;
  ingredientId: string;
  ingredientName: string;
  foodId: string | null;
  requestedQuantity: string;
  requestedUnit: string;
}

/** Personal Food Log row created for the acting user when cook is applied. */
export interface RecipeCookFoodLogResponse {
  id: string;
  userId: string;
  recipeId: string | null;
  servings: string | null;
  title: string | null;
}

/**
 * Body of `POST /recipes/:id/cook`.
 * `mode` defaults to `preview`. `confirm: true` is the same as `mode: apply`.
 * `createFoodLog` is allowed only on apply and writes a Personal entry for
 * the signed-in user.
 */
export interface RecipeCookRequest {
  servings: string;
  mode?: RecipeCookMode;
  confirm?: boolean;
  createFoodLog?: boolean;
}

/**
 * `POST /recipes/:id/cook`.
 * Preview plans deductions and does not write. Apply subtracts stock through
 * the pantry service. Issues list every ingredient that could not be deducted.
 */
export interface RecipeCookResponse {
  recipeId: string;
  moduleId: string;
  servings: string;
  storedServings: string;
  mode: RecipeCookMode;
  applied: boolean;
  deductions: RecipeCookDeductionResponse[];
  issues: RecipeCookIssueResponse[];
  foodLogEntry: RecipeCookFoodLogResponse | null;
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
