export const MEAL_PLANNING_MODULE_ID = 'meal-planning';

/** Seven calendar days, starting at the requested date. */
export const MEAL_PLAN_WEEK_LENGTH = 7;

/**
 * Inclusive length of `GET /meal-plan`. A non-leap year fits.
 * A leap year from January 1 through December 31 is 366 days.
 */
export const MEAL_PLAN_MAX_RANGE_DAYS = 366;

export const DEFAULT_MEAL_SLOTS = [
  { name: 'Breakfast', sortOrder: 0 },
  { name: 'Lunch', sortOrder: 1 },
  { name: 'Dinner', sortOrder: 2 },
  { name: 'Snacks', sortOrder: 3 },
] as const;

export interface MealSlotDraft {
  name: string;
  /** Null appends after the current highest sort order. */
  sortOrder: number | null;
}

export interface MealSlotUpdate {
  name?: string;
  sortOrder?: number;
}

export interface MealSlotRecord {
  id: string;
  householdId: string;
  name: string;
  sortOrder: number;
  createdById: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MealPlanEntryDraft {
  date: string;
  slotId: string;
  recipeId: string | null;
  title: string | null;
  servings: string;
  note: string | null;
}

/** Present fields replace the stored value. Omitted fields stay as they are. */
export interface MealPlanEntryUpdate {
  date?: string;
  slotId?: string;
  recipeId?: string | null;
  title?: string | null;
  servings?: string;
  note?: string | null;
}

/** At least one field is set. Omitted fields stay as they are. */
export interface MealPlanEntryMove {
  date?: string;
  slotId?: string;
}

export interface MealPlanEntryRecord {
  id: string;
  householdId: string;
  date: string;
  slotId: string;
  slotSortOrder: number;
  recipeId: string | null;
  title: string | null;
  servings: string;
  note: string | null;
  createdById: string | null;
  ownershipScope: 'HOUSEHOLD' | 'PERSONAL';
  visibility: 'HOUSEHOLD' | 'PRIVATE' | 'SELECTED_USERS';
  privacyControllerUserId: string | null;
  sensitivity: 'STANDARD' | 'SENSITIVE';
  createdAt: Date;
  updatedAt: Date;
}
