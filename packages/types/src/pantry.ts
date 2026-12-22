/**
 * Household pantry responses for locations, stock, roll-ups, and consume.
 * Quantities are decimal strings. Units are canonical ids from `@vita/units`.
 * `foodId` is a Core catalog id. Domain tags live on the pantry item.
 */

export const PANTRY_DOMAINS = [
  'food',
  'apothecary',
  'cleaning',
  'brewing',
  'supplement',
] as const;

export type PantryDomain = (typeof PANTRY_DOMAINS)[number];

export function isPantryDomain(value: string): value is PantryDomain {
  return (PANTRY_DOMAINS as readonly string[]).includes(value);
}

/** `edible` is accepted on input and stored as `food`. */
export const PANTRY_FOOD_DOMAIN = 'food' as const;

export interface PantryLocationResponse {
  id: string;
  householdId: string;
  name: string;
  sortOrder: number;
  parentId: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PantryLocationTreeNode extends PantryLocationResponse {
  children: PantryLocationTreeNode[];
}

/** `GET /pantry/locations`. `locations` is the tree walked parent-before-child. */
export interface PantryLocationListResponse {
  locations: PantryLocationResponse[];
  tree: PantryLocationTreeNode[];
}

/**
 * One stock row in one location.
 * `groupKey` is `food:<foodId>` or `name:<nameKey>`.
 * `lowStockThreshold` is in `unit`. Null means this row sets no threshold.
 * `categories` defaults to `food`.
 */
export interface PantryItemResponse {
  id: string;
  householdId: string;
  locationId: string;
  locationName: string;
  foodId: string | null;
  name: string;
  nameKey: string;
  groupKey: string;
  quantity: string;
  unit: string;
  expiresAt: string | null;
  lowStockThreshold: string | null;
  categories: PantryDomain[];
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PantryRollupLocationResponse {
  itemId: string;
  locationId: string;
  locationName: string;
  quantity: string;
  unit: string;
  /** Null when this location's unit cannot convert into the roll-up unit. */
  quantityInTotalUnit: string | null;
}

/**
 * Household total for one item across locations.
 * `compatible` is false when the locations do not share a convertible unit.
 * `lowStock` is null when no threshold is set or the units are incompatible.
 * A set threshold means "keep at least this much in the household". When
 * several locations set one, the household is low at the highest of them.
 */
export interface PantryRollupResponse {
  groupKey: string;
  foodId: string | null;
  name: string;
  nameKey: string;
  categories: PantryDomain[];
  compatible: boolean;
  totalQuantity: string | null;
  unit: string | null;
  lowStock: boolean | null;
  locations: PantryRollupLocationResponse[];
}

/**
 * `GET /pantry/items`.
 * `items` follows the query filters. `rollups` are the household totals for
 * the same category scope, including locations the item filter left out.
 */
export interface PantryItemListResponse {
  items: PantryItemResponse[];
  rollups: PantryRollupResponse[];
}

/** Amount taken from one location. `quantity` is in that row's unit. */
export interface PantryDrawResponse {
  itemId: string;
  locationId: string;
  locationName: string;
  quantity: string;
  unit: string;
  requestedQuantity: string;
  requestedUnit: string;
}

/**
 * `POST /pantry/items/:id/consume` and `POST /pantry/consume`.
 * `drawn` is the locations the quantity came from, in draw order.
 * `items` are those rows after the subtraction.
 */
export interface PantryConsumeResponse {
  groupKey: string;
  foodId: string | null;
  name: string;
  requestedQuantity: string;
  requestedUnit: string;
  drawn: PantryDrawResponse[];
  items: PantryItemResponse[];
}
