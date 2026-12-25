import type { ShoppingItemSource, ShoppingVisibility } from '@vita/types';

export const SHOPPING_MODULE_ID = 'shopping';

export const SHOPPING_READ = 'shopping:read';
export const SHOPPING_WRITE = 'shopping:write';

export interface ShoppingListDraft {
  name: string;
}

export interface ShoppingListUpdate {
  name?: string;
}

export interface ShoppingListRecord {
  id: string;
  householdId: string;
  name: string;
  createdById: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ShoppingItemDraft {
  listId: string;
  foodId: string | null;
  name: string;
  nameKey: string;
  quantity: string | null;
  unit: string | null;
  source: ShoppingItemSource;
  sourceModule: string;
  store: string | null;
  category: string | null;
  visibility: ShoppingVisibility;
  visibleUserIds: readonly string[];
  /** Inclusive meal-plan start. Null for items that were not generated. */
  generationStart?: string | null;
  /** Inclusive meal-plan end. Null for items that were not generated. */
  generationEnd?: string | null;
}

export interface ShoppingItemUpdate {
  foodId?: string | null;
  name?: string;
  nameKey?: string;
  quantity?: string | null;
  unit?: string | null;
  store?: string | null;
  category?: string | null;
  visibility?: ShoppingVisibility;
  visibleUserIds?: readonly string[];
}

export interface ShoppingItemRecord {
  id: string;
  householdId: string;
  listId: string;
  foodId: string | null;
  name: string;
  nameKey: string;
  quantity: string | null;
  unit: string | null;
  checked: boolean;
  checkedBy: string | null;
  checkedAt: Date | null;
  source: ShoppingItemSource;
  sourceModule: string;
  store: string | null;
  category: string | null;
  visibility: ShoppingVisibility;
  visibleUserIds: readonly string[];
  createdBy: string;
  ownershipScope: 'HOUSEHOLD' | 'PERSONAL';
  privacyControllerUserId: string | null;
  sensitivity: 'STANDARD' | 'SENSITIVE';
  generationStart: string | null;
  generationEnd: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ShoppingItemQuery {
  store: string | null;
  groupBy: 'store' | 'category' | null;
}

export interface ShoppingCheckOff {
  skipPantryRestock: boolean;
  restockLocationId: string | null;
  expiryDate: string | null;
}

export const SHOPPING_RESTOCK_PANTRY_KEY = 'shopping.restockPantry';
export const SHOPPING_DEFAULT_RESTOCK_QUANTITY = '1';
export const SHOPPING_DEFAULT_RESTOCK_UNIT = 'each';

export interface ShoppingStorePreferenceRecord {
  kind: 'FOOD' | 'NAME' | 'CATEGORY';
  matchKey: string;
  store: string;
}

/** Trim, collapse whitespace, and lowercase. Used for names, stores, and categories. */
export function shoppingNameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}
