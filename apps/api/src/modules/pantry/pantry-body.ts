import { readClientHouseholdId } from '../../authorization/client-household.js';
import { PantryInputError } from './pantry.error.js';
import type {
  PantryConsumeRequest,
  PantryItemDraft,
  PantryItemQuery,
  PantryItemUpdate,
  PantryLocationDraft,
  PantryLocationUpdate,
} from './pantry.js';
import {
  readConsume,
  readItemDraft,
  readItemQuery,
  readItemUpdate,
  readLocationDraft,
  readLocationUpdate,
  readMoveTarget,
  readPantryId,
  rejectOutsideFields,
  rejectRepeatedQuery,
} from './pantry-validation.js';

const LOCATION_CREATE_KEYS = [
  'name',
  'sortOrder',
  'parentId',
  'householdId',
] as const;

const LOCATION_UPDATE_KEYS = [
  'name',
  'sortOrder',
  'parentId',
  'householdId',
] as const;

const ITEM_CREATE_KEYS = [
  'locationId',
  'foodId',
  'name',
  'quantity',
  'unit',
  'expiresAt',
  'lowStockThreshold',
  'categories',
  'householdId',
] as const;

const ITEM_UPDATE_KEYS = [
  'locationId',
  'foodId',
  'name',
  'quantity',
  'unit',
  'expiresAt',
  'lowStockThreshold',
  'categories',
  'householdId',
] as const;

const CONSUME_KEYS = ['quantity', 'unit', 'householdId'] as const;

const HOUSEHOLD_CONSUME_KEYS = [
  'quantity',
  'unit',
  'foodId',
  'name',
  'householdId',
] as const;

const ITEM_QUERY_KEYS = [
  'category',
  'lowStock',
  'expiringWithinDays',
  'locationId',
  'householdId',
] as const;

const DELETE_KEYS = ['moveToLocationId', 'householdId'] as const;

export interface ParsedHousehold {
  clientHouseholdId?: string;
}

export interface ParsedLocationCreate extends ParsedHousehold {
  draft: PantryLocationDraft;
}

export interface ParsedLocationUpdate extends ParsedHousehold {
  update: PantryLocationUpdate;
}

export interface ParsedItemCreate extends ParsedHousehold {
  draft: PantryItemDraft;
}

export interface ParsedItemUpdate extends ParsedHousehold {
  update: PantryItemUpdate;
}

export interface ParsedConsume extends ParsedHousehold {
  request: PantryConsumeRequest;
}

export interface ParsedHouseholdConsume extends ParsedConsume {
  foodId: string | null;
  name: string | null;
}

export interface ParsedItemQuery extends ParsedHousehold {
  filter: PantryItemQuery;
}

export interface ParsedLocationDelete extends ParsedHousehold {
  moveToLocationId: string | null;
}

export function parseCreateLocation(body: unknown): ParsedLocationCreate {
  const record = requireObject(
    body,
    'Pantry location body must be a JSON object.',
  );
  rejectOutsideFields(record, LOCATION_CREATE_KEYS, 'Pantry location body');
  return { draft: readLocationDraft(record), ...claim(record) };
}

export function parseUpdateLocation(body: unknown): ParsedLocationUpdate {
  const record = requireObject(
    body,
    'Pantry location body must be a JSON object.',
  );
  rejectOutsideFields(record, LOCATION_UPDATE_KEYS, 'Pantry location body');
  return { update: readLocationUpdate(record), ...claim(record) };
}

export function parseCreateItem(body: unknown): ParsedItemCreate {
  const record = requireObject(body, 'Pantry item body must be a JSON object.');
  rejectOutsideFields(record, ITEM_CREATE_KEYS, 'Pantry item body');
  return { draft: readItemDraft(record), ...claim(record) };
}

export function parseUpdateItem(body: unknown): ParsedItemUpdate {
  const record = requireObject(body, 'Pantry item body must be a JSON object.');
  rejectOutsideFields(record, ITEM_UPDATE_KEYS, 'Pantry item body');
  return { update: readItemUpdate(record), ...claim(record) };
}

export function parseConsume(body: unknown): ParsedConsume {
  const record = requireObject(body, 'Consume body must be a JSON object.');
  rejectOutsideFields(record, CONSUME_KEYS, 'Consume body');
  return { request: readConsume(record), ...claim(record) };
}

export function parseHouseholdConsume(body: unknown): ParsedHouseholdConsume {
  const record = requireObject(body, 'Consume body must be a JSON object.');
  rejectOutsideFields(record, HOUSEHOLD_CONSUME_KEYS, 'Consume body');
  const foodId = readOptionalFood(record);
  const name =
    has(record, 'name') && record.name !== null
      ? readConsumeName(record.name)
      : null;
  if ((foodId === null) === (name === null)) {
    throw new PantryInputError('Consume must include either foodId or name.');
  }
  return { request: readConsume(record), foodId, name, ...claim(record) };
}

export function parseItemQuery(query: {
  [key: string]: unknown;
}): ParsedItemQuery {
  const record = requireObject(query, 'Pantry item query must be a query.');
  rejectRepeatedQuery(record);
  rejectOutsideFields(record, ITEM_QUERY_KEYS, 'Pantry item query');
  return { filter: readItemQuery(record), ...claim(record) };
}

export function parseLocationDelete(
  query: { [key: string]: unknown },
  body: unknown,
): ParsedLocationDelete {
  const queryRecord = requireObject(
    query,
    'Pantry location delete must be a query.',
  );
  rejectRepeatedQuery(queryRecord);
  rejectOutsideFields(queryRecord, DELETE_KEYS, 'Pantry location delete');
  const bodyRecord = bodyObject(body);
  if (bodyRecord !== null) {
    rejectOutsideFields(bodyRecord, DELETE_KEYS, 'Pantry location delete');
  }
  const queryTarget = readMoveTarget(queryRecord.moveToLocationId);
  const bodyTarget =
    bodyRecord === null ? null : readMoveTarget(bodyRecord.moveToLocationId);
  if (
    queryTarget !== null &&
    bodyTarget !== null &&
    queryTarget !== bodyTarget
  ) {
    throw new PantryInputError(
      'moveToLocationId in the query and body must match.',
    );
  }
  const household = claim(bodyRecord ?? queryRecord);
  const queryHousehold = claim(queryRecord);
  if (
    household.clientHouseholdId !== undefined &&
    queryHousehold.clientHouseholdId !== undefined &&
    household.clientHouseholdId !== queryHousehold.clientHouseholdId
  ) {
    throw new PantryInputError('householdId in the query and body must match.');
  }
  return {
    moveToLocationId: bodyTarget ?? queryTarget,
    ...(household.clientHouseholdId !== undefined ? household : queryHousehold),
  };
}

export function parseLocationId(id: string): string {
  return readPantryId(id, 'Location id');
}

export function parseItemId(id: string): string {
  return readPantryId(id, 'Item id');
}

function readOptionalFood(record: Record<string, unknown>): string | null {
  if (!has(record, 'foodId') || record.foodId === null) {
    return null;
  }
  return readPantryId(
    typeof record.foodId === 'string' ? record.foodId : '',
    'Food',
  );
}

function readConsumeName(value: unknown): string {
  if (typeof value !== 'string') {
    throw new PantryInputError('Name must be text.');
  }
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed === '') {
    throw new PantryInputError('Name is required.');
  }
  return trimmed;
}

function claim(record: Record<string, unknown>): ParsedHousehold {
  const household = readClientHouseholdId(record);
  return household.supplied ? { clientHouseholdId: household.householdId } : {};
}

function bodyObject(body: unknown): Record<string, unknown> | null {
  if (body === undefined || body === null || body === '') {
    return null;
  }
  return requireObject(body, 'Pantry location delete must be a JSON object.');
}

function requireObject(
  value: unknown,
  message: string,
): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new PantryInputError(message);
  }
  return value as Record<string, unknown>;
}

function has(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}
