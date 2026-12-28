/** Registry id of the kitchen cookbook. Phase 1 HTTP uses only this book. */
export const RECIPES_MODULE_ID = 'recipes';

export type RecipeUnitSystem = 'IMPERIAL' | 'METRIC';

export interface RecipeScopeInput {
  householdId: string;
  /** Omitted means {@link RECIPES_MODULE_ID}. Callers pass another book id. */
  moduleId?: string;
}

export interface RecipeScope {
  householdId: string;
  moduleId: string;
}

export type RecipeQuantityFormat = 'fraction' | 'decimal';

export type RecipeSubRecipeUnit = 'batch' | 'serving';

export interface RecipeIngredientDraft {
  quantity: string;
  quantityDisplay?: string;
  quantityFormat?: RecipeQuantityFormat;
  quantityNumerator?: string;
  quantityDenominator?: string;
  unit: string;
  foodId: string | null;
  subRecipeId?: string | null;
  name: string;
  note: string | null;
}

export interface RecipeStepDraft {
  text: string;
}

export interface RecipeHeadingDraft {
  name: string;
  beforeIndex: number;
}

export interface RecipeExtraTimeDraft {
  name: string;
  minutes: number;
}

/** A recipe the service can store. Units are canonical ids from `@vita/units`. */
export interface RecipeDraft {
  title: string;
  description: string | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  servings: string;
  sourceUrl: string | null;
  unitSystem: RecipeUnitSystem | null;
  tags: readonly string[];
  ingredients: readonly RecipeIngredientDraft[];
  steps: readonly RecipeStepDraft[];
  ingredientHeadings?: readonly RecipeHeadingDraft[];
  stepHeadings?: readonly RecipeHeadingDraft[];
  extraTimes?: readonly RecipeExtraTimeDraft[];
}

/** Present fields replace the stored value. Omitted fields stay as they are. */
export interface RecipeUpdate {
  title?: string;
  description?: string | null;
  prepMinutes?: number | null;
  cookMinutes?: number | null;
  servings?: string;
  sourceUrl?: string | null;
  unitSystem?: RecipeUnitSystem | null;
  tags?: readonly string[];
  ingredients?: readonly RecipeIngredientDraft[];
  steps?: readonly RecipeStepDraft[];
  ingredientHeadings?: readonly RecipeHeadingDraft[];
  stepHeadings?: readonly RecipeHeadingDraft[];
  extraTimes?: readonly RecipeExtraTimeDraft[];
}

export interface RecipeSearch {
  query: string | null;
  tag: string | null;
  maxTotalMinutes: number | null;
}

export interface RecipeIngredientRecord {
  id: string;
  position: number;
  quantity: string;
  quantityDisplay: string;
  quantityFormat: RecipeQuantityFormat;
  quantityNumerator: string;
  quantityDenominator: string;
  unit: string;
  foodId: string | null;
  subRecipeId: string | null;
  /**
   * Present after a single-recipe read. Null when the line is not a
   * sub-recipe or the viewer cannot read the linked recipe.
   */
  subRecipe?: RecipeSubRecipeView | null;
  name: string;
  note: string | null;
}

/**
 * Fetched sub-recipe for display. Ingredient amounts are scaled to the
 * parent use. Times are the sub-recipe's stored values and are not scaled.
 */
export interface RecipeSubRecipeView {
  id: string;
  title: string;
  servings: string;
  prepMinutes: number | null;
  cookMinutes: number | null;
  extraTimes: readonly RecipeExtraTimeRecord[];
  scale: string;
  ingredients: readonly RecipeIngredientRecord[];
  steps: readonly RecipeStepRecord[];
  ingredientHeadings: readonly RecipeHeadingRecord[];
  stepHeadings: readonly RecipeHeadingRecord[];
}

export interface RecipeStepRecord {
  id: string;
  position: number;
  text: string;
}

export interface RecipeHeadingRecord {
  id: string;
  position: number;
  beforeIndex: number;
  name: string;
}

export interface RecipeExtraTimeRecord {
  id: string;
  position: number;
  name: string;
  minutes: number;
}

export interface RecipeRecord {
  id: string;
  householdId: string;
  moduleId: string;
  title: string;
  description: string | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  extraTimes: readonly RecipeExtraTimeRecord[];
  servings: string;
  sourceUrl: string | null;
  unitSystem: RecipeUnitSystem | null;
  tags: readonly string[];
  /** Public id of a Core FileAsset. Null when the recipe has no photo. */
  photoFileAssetId: string | null;
  ingredients: readonly RecipeIngredientRecord[];
  steps: readonly RecipeStepRecord[];
  ingredientHeadings: readonly RecipeHeadingRecord[];
  stepHeadings: readonly RecipeHeadingRecord[];
  createdById: string | null;
  ownershipScope: 'HOUSEHOLD' | 'PERSONAL';
  visibility: 'HOUSEHOLD' | 'PRIVATE' | 'SELECTED_USERS';
  privacyControllerUserId: string | null;
  sensitivity: 'STANDARD' | 'SENSITIVE';
  /** When this recipe was last cooked. Null until a cook is recorded. */
  lastCookedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
