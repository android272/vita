import { readClientHouseholdId } from '../../authorization/client-household.js';
import { MealPlanInputError } from './meal-plan.error.js';
import type {
  MealPlanEntryDraft,
  MealPlanEntryMove,
  MealPlanEntryUpdate,
  MealSlotDraft,
  MealSlotUpdate,
} from './meal-plan.js';
import {
  readDateRange,
  readEntryDraft,
  readEntryMove,
  readEntryUpdate,
  readMealPlanId,
  readSlotDraft,
  readSlotUpdate,
  readSubtractPantry,
  readWeekCopy,
  rejectOutsideFields,
  rejectRepeatedQuery,
} from './meal-plan-validation.js';

const SLOT_CREATE_KEYS = ['name', 'sortOrder', 'householdId'] as const;
const SLOT_UPDATE_KEYS = ['name', 'sortOrder', 'householdId'] as const;
const ENTRY_CREATE_KEYS = [
  'date',
  'slotId',
  'recipeId',
  'title',
  'servings',
  'note',
  'householdId',
] as const;
const ENTRY_UPDATE_KEYS = [
  'date',
  'slotId',
  'recipeId',
  'title',
  'servings',
  'note',
  'householdId',
] as const;
const MOVE_KEYS = ['date', 'slotId', 'householdId'] as const;
const RANGE_KEYS = ['start', 'end', 'householdId'] as const;
const COPY_KEYS = [
  'sourceWeekStart',
  'targetWeekStart',
  'householdId',
] as const;
const GENERATE_KEYS = [
  'listId',
  'start',
  'end',
  'subtractPantry',
  'householdId',
] as const;

export interface ParsedSlotCreate {
  draft: MealSlotDraft;
  clientHouseholdId?: string;
}

export interface ParsedSlotUpdate {
  update: MealSlotUpdate;
  clientHouseholdId?: string;
}

export interface ParsedEntryCreate {
  draft: MealPlanEntryDraft;
  clientHouseholdId?: string;
}

export interface ParsedEntryUpdate {
  update: MealPlanEntryUpdate;
  clientHouseholdId?: string;
}

export interface ParsedEntryMove {
  move: MealPlanEntryMove;
  clientHouseholdId?: string;
}

export interface ParsedRange {
  start: string;
  end: string;
  clientHouseholdId?: string;
}

export interface ParsedWeekCopy {
  sourceWeekStart: string;
  targetWeekStart: string;
  clientHouseholdId?: string;
}

export interface ParsedGenerateShoppingList {
  listId: string;
  start: string;
  end: string;
  subtractPantry: boolean;
  clientHouseholdId?: string;
}

export function parseCreateSlot(body: unknown): ParsedSlotCreate {
  const record = requireObject(body, 'Meal slot body must be a JSON object.');
  rejectOutsideFields(record, SLOT_CREATE_KEYS, 'Meal slot body');
  return { draft: readSlotDraft(record), ...claim(record) };
}

export function parseUpdateSlot(body: unknown): ParsedSlotUpdate {
  const record = requireObject(body, 'Meal slot body must be a JSON object.');
  rejectOutsideFields(record, SLOT_UPDATE_KEYS, 'Meal slot body');
  return { update: readSlotUpdate(record), ...claim(record) };
}

export function parseCreateEntry(body: unknown): ParsedEntryCreate {
  const record = requireObject(body, 'Meal plan body must be a JSON object.');
  rejectOutsideFields(record, ENTRY_CREATE_KEYS, 'Meal plan body');
  return { draft: readEntryDraft(record), ...claim(record) };
}

export function parseUpdateEntry(body: unknown): ParsedEntryUpdate {
  const record = requireObject(body, 'Meal plan body must be a JSON object.');
  rejectOutsideFields(record, ENTRY_UPDATE_KEYS, 'Meal plan body');
  return { update: readEntryUpdate(record), ...claim(record) };
}

export function parseMoveEntry(body: unknown): ParsedEntryMove {
  const record = requireObject(body, 'Move body must be a JSON object.');
  rejectOutsideFields(record, MOVE_KEYS, 'Move body');
  return { move: readEntryMove(record), ...claim(record) };
}

export function parseRange(query: { [key: string]: unknown }): ParsedRange {
  const record = requireObject(query, 'Meal plan query must be a query.');
  rejectRepeatedQuery(record);
  rejectOutsideFields(record, RANGE_KEYS, 'Meal plan query');
  return { ...readDateRange(record), ...claim(record) };
}

export function parseCopyWeek(body: unknown): ParsedWeekCopy {
  const record = requireObject(body, 'Copy week body must be a JSON object.');
  rejectOutsideFields(record, COPY_KEYS, 'Copy week body');
  return { ...readWeekCopy(record), ...claim(record) };
}

export function parseGenerateShoppingList(
  body: unknown,
): ParsedGenerateShoppingList {
  const record = requireObject(
    body,
    'Generate shopping list body must be a JSON object.',
  );
  rejectOutsideFields(record, GENERATE_KEYS, 'Generate shopping list body');
  if (typeof record.listId !== 'string') {
    throw new MealPlanInputError('Shopping list is required.');
  }
  return {
    listId: readMealPlanId(record.listId, 'Shopping list'),
    ...readDateRange(record),
    subtractPantry: readSubtractPantry(record.subtractPantry),
    ...claim(record),
  };
}

export function parseSlotId(id: string): string {
  return readMealPlanId(id, 'Meal slot');
}

export function parseEntryId(id: string): string {
  return readMealPlanId(id, 'Meal plan entry');
}

function claim(record: Record<string, unknown>): {
  clientHouseholdId?: string;
} {
  const household = readClientHouseholdId(record);
  return household.supplied ? { clientHouseholdId: household.householdId } : {};
}

function requireObject(
  value: unknown,
  message: string,
): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new MealPlanInputError(message);
  }
  return value as Record<string, unknown>;
}
