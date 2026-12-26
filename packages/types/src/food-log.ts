import type { FileAssetStatus } from './file-asset.js';
import type { NutrientDisplayTier } from './nutrient.js';

/**
 * Photo on a food log response.
 * `contentUrl` and `thumbnailUrl` are Core file routes. They require the
 * session cookie. Storage keys are not included.
 */
export interface FoodLogPhoto {
  id: string;
  mimeType: string | null;
  byteSize: number | null;
  status: FileAssetStatus;
  hasThumbnail: boolean;
  contentUrl: string;
  thumbnailUrl: string | null;
}

export const FOOD_LOG_NUTRITION_STATUSES = [
  'complete',
  'partial',
  'missing',
] as const;

export type FoodLogNutritionStatus =
  (typeof FOOD_LOG_NUTRITION_STATUSES)[number];

export const FOOD_LOG_NUTRITION_SOURCES = [
  'recipe',
  'food',
  'free-text',
] as const;

export type FoodLogNutritionSource =
  (typeof FOOD_LOG_NUTRITION_SOURCES)[number];

/**
 * One nutrient or calculation problem copied into a food log snapshot.
 * `code` matches `NutritionIssueCode` in `@vita/core`, or `MISSING_NUTRITION`
 * for a free-text entry.
 */
export interface FoodLogNutritionIssue {
  code: string;
  message: string;
  ingredientId: string | null;
  foodId: string | null;
  nutrientCode: string | null;
}

/** One nutrient amount stored on an entry or summed for a day. */
export interface FoodLogNutrientTotal {
  code: string;
  name: string;
  unit: string;
  amount: number;
  status: 'complete' | 'partial';
  displayTier: NutrientDisplayTier;
  parentCode: string | null;
  displayOrder: number;
}

/**
 * Cached nutrition for one food log entry.
 * Recipe and food entries use `calculateRecipeNutrition`. Free-text entries
 * have status `missing` and an empty nutrient list.
 */
export interface FoodLogNutritionSnapshot {
  status: FoodLogNutritionStatus;
  source: FoodLogNutritionSource;
  nutrients: FoodLogNutrientTotal[];
  issues: FoodLogNutritionIssue[];
}

/** Kitchen recipe fields a food log entry can show. */
export interface FoodLogRecipeSummary {
  id: string;
  title: string;
  servings: string;
  moduleId: string;
}

/** Catalog food fields a food log entry can show. */
export interface FoodLogFoodSummary {
  id: string;
  name: string;
}

/**
 * `GET /food-log/:id`, and the body of create, update, photo attach, and
 * photo remove. `photo` is null when the entry has no photo.
 * `householdId` is the session household. `userId` is the member who ate.
 */
export interface FoodLogEntryResponse {
  id: string;
  householdId: string;
  userId: string;
  eatenAt: string;
  recipeId: string | null;
  recipe: FoodLogRecipeSummary | null;
  foodId: string | null;
  food: FoodLogFoodSummary | null;
  title: string | null;
  servings: string | null;
  quantity: string | null;
  unit: string | null;
  photo: FoodLogPhoto | null;
  note: string | null;
  nutrition: FoodLogNutritionSnapshot;
  createdAt: string;
  updatedAt: string;
}

/** `GET /food-log`. */
export interface FoodLogListResponse {
  entries: FoodLogEntryResponse[];
}

/**
 * Body of `POST /food-log`.
 * At least one of `recipeId`, `foodId`, or `title` is required.
 * `userId` omitted means the signed-in member. The session household owns
 * the row, so this body has no household id as the owner.
 */
export interface FoodLogWriteInput {
  userId?: string;
  eatenAt: string;
  recipeId?: string | null;
  foodId?: string | null;
  title?: string | null;
  servings?: string | number | null;
  quantity?: string | number | null;
  unit?: string | null;
  note?: string | null;
}

/** Body of `PATCH /food-log/:id`. Omitted fields stay as stored. */
export interface FoodLogUpdateInput {
  userId?: string;
  eatenAt?: string;
  recipeId?: string | null;
  foodId?: string | null;
  title?: string | null;
  servings?: string | number | null;
  quantity?: string | number | null;
  unit?: string | null;
  note?: string | null;
}

/** One entry named on a daily totals response. */
export interface FoodLogTotalsEntry {
  id: string;
  title: string | null;
  status: FoodLogNutritionStatus;
  issues: FoodLogNutritionIssue[];
}

/**
 * `GET /food-log/totals`.
 * `date` is a UTC calendar day, `YYYY-MM-DD`. `userId` is the member whose
 * entries were summed. Totals include nutrients from complete and partial
 * snapshots. Missing and partial entries are listed so the day is not
 * treated as complete when data is absent.
 */
export interface FoodLogTotalsResponse {
  date: string;
  userId: string;
  status: FoodLogNutritionStatus;
  nutrients: FoodLogNutrientTotal[];
  entries: FoodLogTotalsEntry[];
  missingEntryIds: string[];
  partialEntryIds: string[];
}
