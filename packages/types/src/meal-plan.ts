/**
 * Household meal plan responses for slots, calendar entries, and week copy.
 * `date` is a calendar day, `YYYY-MM-DD`. Servings are decimal strings.
 * `recipeId` is a kitchen recipe id. There is no catalog or recipe relation
 * on these types. `recipe` is a summary loaded through the recipe service,
 * or null when the entry has no recipe or that recipe is no longer readable.
 */

export interface MealSlotResponse {
  id: string;
  householdId: string;
  name: string;
  sortOrder: number;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}

/** `GET /meal-plan/slots`. */
export interface MealSlotListResponse {
  slots: MealSlotResponse[];
}

/** Kitchen recipe fields the calendar and shopping generation need. */
export interface MealPlanRecipeSummary {
  id: string;
  title: string;
  servings: string;
  moduleId: string;
}

/**
 * One planned meal.
 * `title` is free text. It can stand alone or sit beside `recipeId`.
 * `servings` is how much of that meal is planned. It defaults to `1`.
 */
export interface MealPlanEntryResponse {
  id: string;
  householdId: string;
  date: string;
  slotId: string;
  recipeId: string | null;
  recipe: MealPlanRecipeSummary | null;
  title: string | null;
  servings: string;
  note: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * `GET /meal-plan?start=&end=`.
 * `start` and `end` are inclusive calendar dates.
 * `slots` are the household's active meal slots.
 * `entries` are the active meals in that range.
 */
export interface MealPlanRangeResponse {
  start: string;
  end: string;
  slots: MealSlotResponse[];
  entries: MealPlanEntryResponse[];
}

/**
 * `POST /meal-plan/copy-week`.
 * `copied` is only the entries inserted into the target week.
 * Entries that were already there are left as they were.
 */
export interface CopyMealPlanWeekResponse {
  sourceWeekStart: string;
  targetWeekStart: string;
  copied: MealPlanEntryResponse[];
}

/** `POST /meal-plan/slots`. `sortOrder` omitted appends after the last slot. */
export interface CreateMealSlotRequest {
  name: string;
  sortOrder?: number | null;
}

/** `PATCH /meal-plan/slots/:id`. At least one field is required. */
export interface UpdateMealSlotRequest {
  name?: string;
  sortOrder?: number;
}

/**
 * `POST /meal-plan/entries`.
 * Provide `recipeId`, `title`, or both. `servings` omitted means `1`.
 */
export interface CreateMealPlanEntryRequest {
  date: string;
  slotId: string;
  recipeId?: string | null;
  title?: string | null;
  servings?: string | number;
  note?: string | null;
}

/** `PATCH /meal-plan/entries/:id`. At least one field is required. */
export interface UpdateMealPlanEntryRequest {
  date?: string;
  slotId?: string;
  recipeId?: string | null;
  title?: string | null;
  servings?: string | number;
  note?: string | null;
}

/**
 * `POST /meal-plan/entries/:id/move`.
 * Provide `date`, `slotId`, or both. Omitted fields stay as they are.
 */
export interface MoveMealPlanEntryRequest {
  date?: string;
  slotId?: string;
}

/**
 * `POST /meal-plan/copy-week`.
 * Each value is the first calendar day of a 7-day window.
 * The copy appends. It does not overwrite the target week.
 */
export interface CopyMealPlanWeekRequest {
  sourceWeekStart: string;
  targetWeekStart: string;
}
