import { PantryUnitError } from './pantry.error.js';
import { convertQuantity } from './pantry-quantity.js';
import {
  pantryNameKey,
  type PantryItemRecord,
  type PantryLocationRecord,
} from './pantry.js';

export interface PantryRestockPurchase {
  eventId: string;
  householdId: string;
  actorUserId: string;
  shoppingItemId: string;
  foodId: string | null;
  name: string;
  quantity: string;
  unit: string;
  locationId: string | null;
  expiryDate: string | null;
  restockRequested: boolean;
}

export interface PantryRestockReversal {
  eventId: string;
  householdId: string;
  actorUserId: string;
  shoppingItemId: string;
}

/**
 * Pick one restock location.
 * Selected location wins when it belongs to the household. Otherwise the
 * matching item's most recently updated location, otherwise the default.
 */
export function resolveRestockLocationId(input: {
  selectedLocationId: string | null;
  locations: readonly PantryLocationRecord[];
  matchingItems: readonly PantryItemRecord[];
}): string {
  if (input.selectedLocationId !== null) {
    const selected = input.locations.find(
      (location) => location.id === input.selectedLocationId,
    );
    if (selected !== undefined) {
      return selected.id;
    }
  }
  const preferred = mostRecentlyUsed(input.matchingItems);
  if (preferred !== null) {
    return preferred.locationId;
  }
  const fallback = defaultLocation(input.locations);
  if (fallback === null) {
    throw new Error('Household has no pantry location for restock.');
  }
  return fallback.id;
}

export function matchingStock(
  items: readonly PantryItemRecord[],
  foodId: string | null,
  name: string,
): PantryItemRecord[] {
  const nameKey = pantryNameKey(name);
  if (foodId !== null) {
    return items.filter((item) => item.foodId === foodId);
  }
  return items.filter(
    (item) => item.foodId === null && item.nameKey === nameKey,
  );
}

export function compatibleStockInLocation(
  items: readonly PantryItemRecord[],
  locationId: string,
  unit: string,
): PantryItemRecord | null {
  for (const item of items) {
    if (item.locationId !== locationId) {
      continue;
    }
    if (unitsCompatible(item.unit, unit)) {
      return item;
    }
  }
  return null;
}

export function unitsCompatible(left: string, right: string): boolean {
  try {
    convertQuantity('1', left, right);
    return true;
  } catch (error: unknown) {
    if (error instanceof PantryUnitError) {
      return false;
    }
    throw error;
  }
}

function mostRecentlyUsed(
  items: readonly PantryItemRecord[],
): PantryItemRecord | null {
  let latest: PantryItemRecord | null = null;
  for (const item of items) {
    if (latest === null || item.updatedAt > latest.updatedAt) {
      latest = item;
    }
  }
  return latest;
}

function defaultLocation(
  locations: readonly PantryLocationRecord[],
): PantryLocationRecord | null {
  const sorted = [...locations].sort(
    (left, right) =>
      left.sortOrder - right.sortOrder ||
      left.name.localeCompare(right.name) ||
      left.id.localeCompare(right.id),
  );
  return sorted[0] ?? null;
}
