import { readClientHouseholdId } from '../../authorization/client-household.js';
import { parseCalendarDate } from './food-log-dates.js';
import { FoodLogInputError } from './food-log.error.js';
import type {
  FoodLogEntryDraft,
  FoodLogEntryUpdate,
  FoodLogListFilter,
} from './food-log.js';
import {
  readEntryDraft,
  readEntryUpdate,
  readFoodLogId,
  readListFilter,
  rejectOutsideFields,
  rejectRepeatedQuery,
} from './food-log-validation.js';

const CREATE_KEYS = [
  'userId',
  'eatenAt',
  'recipeId',
  'foodId',
  'title',
  'servings',
  'quantity',
  'unit',
  'note',
  'householdId',
] as const;

const UPDATE_KEYS = [
  'userId',
  'eatenAt',
  'recipeId',
  'foodId',
  'title',
  'servings',
  'quantity',
  'unit',
  'note',
  'householdId',
] as const;

const LIST_KEYS = ['userId', 'start', 'end', 'householdId'] as const;
const TOTALS_KEYS = ['date', 'userId', 'householdId'] as const;
const HOUSEHOLD_KEYS = ['householdId'] as const;

export interface ParsedFoodLogCreate {
  draft: FoodLogEntryDraft;
  clientHouseholdId?: string;
}

export interface ParsedFoodLogUpdate {
  update: FoodLogEntryUpdate;
  clientHouseholdId?: string;
}

export interface ParsedFoodLogList {
  filter: FoodLogListFilter;
  clientHouseholdId?: string;
}

export interface ParsedFoodLogTotals {
  date: string;
  userId?: string;
  clientHouseholdId?: string;
}

export function parseCreateEntry(
  body: unknown,
  actorUserId: string,
): ParsedFoodLogCreate {
  const record = requireObject(body, 'Food log body must be a JSON object.');
  rejectOutsideFields(record, CREATE_KEYS, 'Food log body');
  return { draft: readEntryDraft(record, actorUserId), ...claim(record) };
}

export function parseUpdateEntry(body: unknown): ParsedFoodLogUpdate {
  const record = requireObject(body, 'Food log body must be a JSON object.');
  rejectOutsideFields(record, UPDATE_KEYS, 'Food log body');
  return { update: readEntryUpdate(record), ...claim(record) };
}

export function parseListQuery(query: {
  [key: string]: unknown;
}): ParsedFoodLogList {
  const record = requireObject(query, 'Food log query must be a query.');
  rejectRepeatedQuery(record);
  rejectOutsideFields(record, LIST_KEYS, 'Food log query');
  return { filter: readListFilter(record), ...claim(record) };
}

export function parseTotalsQuery(query: {
  [key: string]: unknown;
}): ParsedFoodLogTotals {
  const record = requireObject(query, 'Food log totals query must be a query.');
  rejectRepeatedQuery(record);
  rejectOutsideFields(record, TOTALS_KEYS, 'Food log totals query');
  if (record.date === undefined) {
    throw new FoodLogInputError('date is required.');
  }
  const parsed: ParsedFoodLogTotals = {
    date: parseCalendarDate(queryValue(record.date, 'date'), 'date'),
    ...claim(record),
  };
  if (record.userId !== undefined) {
    parsed.userId = readFoodLogId(
      String(queryValue(record.userId, 'userId')),
      'User id',
    );
  }
  return parsed;
}

export function parseHouseholdQuery(query: { [key: string]: unknown }): {
  clientHouseholdId?: string;
} {
  const record = requireObject(query, 'Food log query must be a query.');
  rejectRepeatedQuery(record);
  rejectOutsideFields(record, HOUSEHOLD_KEYS, 'Food log query');
  return claim(record);
}

export function parseEntryId(id: string): string {
  return readFoodLogId(id, 'Food log entry');
}

function claim(record: Record<string, unknown>): {
  clientHouseholdId?: string;
} {
  const household = readClientHouseholdId(record);
  return household.supplied ? { clientHouseholdId: household.householdId } : {};
}

function queryValue(value: unknown, label: string): unknown {
  if (Array.isArray(value)) {
    throw new FoodLogInputError(`${label} must be sent once.`);
  }
  return value;
}

function requireObject(
  value: unknown,
  message: string,
): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new FoodLogInputError(message);
  }
  return value as Record<string, unknown>;
}
