import type { PantryDomain } from '@vita/types';

export const PANTRY_MODULE_ID = 'pantry';

export const DEFAULT_PANTRY_LOCATIONS = [
  { name: 'Pantry', sortOrder: 0 },
  { name: 'Fridge', sortOrder: 1 },
  { name: 'Freezer', sortOrder: 2 },
] as const;

export interface PantryLocationDraft {
  name: string;
  /** Null appends after the current highest sort order. */
  sortOrder: number | null;
  parentId: string | null;
}

export interface PantryLocationUpdate {
  name?: string;
  sortOrder?: number;
  parentId?: string | null;
}

export interface PantryLocationRecord {
  id: string;
  householdId: string;
  name: string;
  sortOrder: number;
  parentId: string | null;
  createdById: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PantryLocationNode extends PantryLocationRecord {
  children: PantryLocationNode[];
}

export interface PantryItemDraft {
  locationId: string;
  foodId: string | null;
  name: string;
  nameKey: string;
  quantity: string;
  unit: string;
  expiresAt: string | null;
  lowStockThreshold: string | null;
  categories: readonly PantryDomain[];
}

export interface PantryItemUpdate {
  locationId?: string;
  foodId?: string | null;
  name?: string;
  nameKey?: string;
  quantity?: string;
  unit?: string;
  expiresAt?: string | null;
  lowStockThreshold?: string | null;
  categories?: readonly PantryDomain[];
}

export interface PantryItemRecord {
  id: string;
  householdId: string;
  locationId: string;
  locationName: string;
  locationSortOrder: number;
  foodId: string | null;
  name: string;
  nameKey: string;
  groupKey: string;
  quantity: string;
  unit: string;
  expiresAt: string | null;
  lowStockThreshold: string | null;
  categories: readonly PantryDomain[];
  createdById: string | null;
  ownershipScope: 'HOUSEHOLD' | 'PERSONAL';
  visibility: 'HOUSEHOLD' | 'PRIVATE' | 'SELECTED_USERS';
  privacyControllerUserId: string | null;
  sensitivity: 'STANDARD' | 'SENSITIVE';
  createdAt: Date;
  updatedAt: Date;
}

/** One active stock row used by roll-up and consume. */
export interface PantryStockLine {
  itemId: string;
  locationId: string;
  locationName: string;
  locationSortOrder: number;
  quantity: string;
  unit: string;
  expiresAt: string | null;
  createdAt: Date;
  lowStockThreshold: string | null;
  foodId: string | null;
  name: string;
  nameKey: string;
  categories: readonly PantryDomain[];
}

export interface PantryItemQuery {
  category: PantryCategoryQuery;
  locationId: string | null;
  expiringWithinDays: number | null;
  lowStock: boolean;
}

export type PantryCategoryQuery =
  { kind: 'domains'; domains: readonly PantryDomain[] } | { kind: 'all' };

export interface PantryConsumeRequest {
  quantity: string;
  unit: string;
}

export function pantryNameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** foodId wins over the free-text name when both are present. */
export function pantryGroupKey(foodId: string | null, nameKey: string): string {
  if (foodId !== null) {
    return `food:${foodId}`;
  }
  return `name:${nameKey}`;
}

export function stockLine(item: PantryItemRecord): PantryStockLine {
  return {
    itemId: item.id,
    locationId: item.locationId,
    locationName: item.locationName,
    locationSortOrder: item.locationSortOrder,
    quantity: item.quantity,
    unit: item.unit,
    expiresAt: item.expiresAt,
    createdAt: item.createdAt,
    lowStockThreshold: item.lowStockThreshold,
    foodId: item.foodId,
    name: item.name,
    nameKey: item.nameKey,
    categories: item.categories,
  };
}
