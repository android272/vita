/**
 * Household shopping list responses for lists, items, and store grouping.
 * Quantities are decimal strings. Units are canonical ids from `@vita/units`.
 * `foodId` is a Core catalog id. Visibility is enforced on every read and write.
 */

export const SHOPPING_ITEM_SOURCES = ['MANUAL', 'MEAL_PLAN'] as const;

export type ShoppingItemSource = (typeof SHOPPING_ITEM_SOURCES)[number];

export function isShoppingItemSource(
  value: string,
): value is ShoppingItemSource {
  return (SHOPPING_ITEM_SOURCES as readonly string[]).includes(value);
}

export const SHOPPING_VISIBILITIES = [
  'HOUSEHOLD',
  'PRIVATE',
  'SELECTED_USERS',
] as const;

export type ShoppingVisibility = (typeof SHOPPING_VISIBILITIES)[number];

export function isShoppingVisibility(
  value: string,
): value is ShoppingVisibility {
  return (SHOPPING_VISIBILITIES as readonly string[]).includes(value);
}

export const SHOPPING_ITEM_GROUP_BY = ['store', 'category'] as const;

export type ShoppingItemGroupBy = (typeof SHOPPING_ITEM_GROUP_BY)[number];

export function isShoppingItemGroupBy(
  value: string,
): value is ShoppingItemGroupBy {
  return (SHOPPING_ITEM_GROUP_BY as readonly string[]).includes(value);
}

export interface ShoppingListResponse {
  id: string;
  householdId: string;
  name: string;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}

/** `GET /shopping/lists`. */
export interface ShoppingListCollectionResponse {
  lists: ShoppingListResponse[];
}

/**
 * One shopping line.
 * `visibleUserIds` is the SELECTED_USERS join table. It is empty otherwise.
 * `createdBy` is the member who added the item. PRIVATE is that member only.
 */
export interface ShoppingItemResponse {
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
  checkedAt: string | null;
  source: ShoppingItemSource;
  sourceModule: string;
  store: string | null;
  category: string | null;
  visibility: ShoppingVisibility;
  visibleUserIds: string[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

/** One store or category bucket. A null key is the unassigned group. */
export interface ShoppingItemGroupResponse {
  key: string | null;
  items: ShoppingItemResponse[];
}

/**
 * `GET /shopping/lists/:listId/items`.
 * `groups` is present when `groupBy` is `store` or `category`.
 */
export interface ShoppingItemListResponse {
  items: ShoppingItemResponse[];
  groups?: ShoppingItemGroupResponse[];
}

/** `POST /shopping/lists/:listId/clear-checked`. Hidden checked items stay. */
export interface ShoppingClearCheckedResponse {
  clearedIds: string[];
}
