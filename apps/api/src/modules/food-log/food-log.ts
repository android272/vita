import type { FoodLogNutritionSnapshot } from '@vita/types';

/** Registry id of the food log module. */
export const FOOD_LOG_MODULE_ID = 'food-log';

export interface FoodLogEntryDraft {
  userId: string;
  eatenAt: Date;
  recipeId: string | null;
  foodId: string | null;
  title: string | null;
  servings: string | null;
  quantity: string | null;
  unit: string | null;
  note: string | null;
  createdById: string;
}

export interface FoodLogEntryUpdate {
  userId?: string;
  eatenAt?: Date;
  recipeId?: string | null;
  foodId?: string | null;
  title?: string | null;
  servings?: string | null;
  quantity?: string | null;
  unit?: string | null;
  note?: string | null;
}

export interface FoodLogListFilter {
  userId?: string;
  start?: Date;
  end?: Date;
}

export interface FoodLogEntryRecord {
  id: string;
  householdId: string;
  userId: string;
  ownershipScope: 'HOUSEHOLD' | 'PERSONAL';
  sensitivity: 'STANDARD' | 'SENSITIVE';
  eatenAt: Date;
  recipeId: string | null;
  foodId: string | null;
  title: string | null;
  servings: string | null;
  quantity: string | null;
  unit: string | null;
  photoAssetId: string | null;
  note: string | null;
  nutritionSnapshot: FoodLogNutritionSnapshot;
  createdAt: Date;
  updatedAt: Date;
}

export interface FoodLogStoredWrite {
  nutritionSnapshot: FoodLogNutritionSnapshot;
  title: string | null;
}
