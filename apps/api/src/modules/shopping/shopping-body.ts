import { readClientHouseholdId } from '../../authorization/client-household.js';
import { ShoppingInputError } from './shopping.error.js';
import type {
  ShoppingCheckOff,
  ShoppingItemDraft,
  ShoppingItemQuery,
  ShoppingItemUpdate,
  ShoppingListDraft,
  ShoppingListUpdate,
} from './shopping.js';
import {
  readCheckOff,
  readItemDraft,
  readItemQuery,
  readItemUpdate,
  readListDraft,
  readListUpdate,
  readShoppingId,
  rejectOutsideFields,
  rejectRepeatedQuery,
} from './shopping-validation.js';

const LIST_CREATE_KEYS = ['name', 'householdId'] as const;
const LIST_UPDATE_KEYS = ['name', 'householdId'] as const;
const ITEM_CREATE_KEYS = [
  'foodId',
  'name',
  'quantity',
  'unit',
  'source',
  'sourceModule',
  'store',
  'category',
  'visibility',
  'visibleUserIds',
  'householdId',
] as const;
const ITEM_UPDATE_KEYS = [
  'foodId',
  'name',
  'quantity',
  'unit',
  'store',
  'category',
  'visibility',
  'visibleUserIds',
  'householdId',
] as const;
const ITEM_QUERY_KEYS = ['store', 'groupBy', 'householdId'] as const;
const HOUSEHOLD_KEYS = ['householdId'] as const;
const ITEM_CHECK_KEYS = [
  'skipPantryRestock',
  'restockLocationId',
  'expiryDate',
  'householdId',
] as const;

export interface ParsedHousehold {
  clientHouseholdId?: string;
}

export interface ParsedListCreate extends ParsedHousehold {
  draft: ShoppingListDraft;
}

export interface ParsedListUpdate extends ParsedHousehold {
  update: ShoppingListUpdate;
}

export interface ParsedItemCreate extends ParsedHousehold {
  draft: ShoppingItemDraft;
}

export interface ParsedItemUpdate extends ParsedHousehold {
  update: ShoppingItemUpdate;
}

export interface ParsedItemQuery extends ParsedHousehold {
  filter: ShoppingItemQuery;
}

export interface ParsedItemCheck extends ParsedHousehold {
  check: ShoppingCheckOff;
}

export function parseCreateList(body: unknown): ParsedListCreate {
  const record = requireObject(
    body,
    'Shopping list body must be a JSON object.',
  );
  rejectOutsideFields(record, LIST_CREATE_KEYS, 'Shopping list body');
  return { draft: readListDraft(record), ...claim(record) };
}

export function parseUpdateList(body: unknown): ParsedListUpdate {
  const record = requireObject(
    body,
    'Shopping list body must be a JSON object.',
  );
  rejectOutsideFields(record, LIST_UPDATE_KEYS, 'Shopping list body');
  return { update: readListUpdate(record), ...claim(record) };
}

export function parseCreateItem(
  listId: string,
  body: unknown,
): ParsedItemCreate {
  const record = requireObject(
    body,
    'Shopping item body must be a JSON object.',
  );
  rejectOutsideFields(record, ITEM_CREATE_KEYS, 'Shopping item body');
  return { draft: readItemDraft(record, listId), ...claim(record) };
}

export function parseUpdateItem(body: unknown): ParsedItemUpdate {
  const record = requireObject(
    body,
    'Shopping item body must be a JSON object.',
  );
  rejectOutsideFields(record, ITEM_UPDATE_KEYS, 'Shopping item body');
  return { update: readItemUpdate(record), ...claim(record) };
}

export function parseItemQuery(query: {
  [key: string]: unknown;
}): ParsedItemQuery {
  const record = requireObject(query, 'Shopping item query must be an object.');
  rejectRepeatedQuery(record);
  rejectOutsideFields(record, ITEM_QUERY_KEYS, 'Shopping item query');
  return { filter: readItemQuery(record), ...claim(record) };
}

export function parseCheckItem(body: unknown): ParsedItemCheck {
  if (body === undefined || body === null || body === '') {
    return {
      check: {
        skipPantryRestock: false,
        restockLocationId: null,
        expiryDate: null,
      },
    };
  }
  const record = requireObject(
    body,
    'Shopping check body must be a JSON object.',
  );
  rejectOutsideFields(record, ITEM_CHECK_KEYS, 'Shopping check body');
  return { check: readCheckOff(record), ...claim(record) };
}

export function parseHouseholdQuery(query: {
  [key: string]: unknown;
}): ParsedHousehold {
  const record = requireObject(query, 'Shopping query must be an object.');
  rejectRepeatedQuery(record);
  rejectOutsideFields(record, HOUSEHOLD_KEYS, 'Shopping query');
  return claim(record);
}

export function parseListId(id: string): string {
  return readShoppingId(id, 'List id');
}

export function parseItemId(id: string): string {
  return readShoppingId(id, 'Item id');
}

export function clientHouseholdClaim(
  value: string | string[] | undefined,
): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (Array.isArray(value)) {
    throw new ShoppingInputError('householdId must be a single value.');
  }
  return value;
}

function claim(record: Record<string, unknown>): ParsedHousehold {
  const household = readClientHouseholdId(record);
  return household.supplied ? { clientHouseholdId: household.householdId } : {};
}

function requireObject(
  value: unknown,
  message: string,
): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ShoppingInputError(message);
  }
  return value as Record<string, unknown>;
}
