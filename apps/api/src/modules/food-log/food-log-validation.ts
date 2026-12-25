import { hasControlCharacter } from '../../repository/plain-text.js';
import { parseEatenAt, parseListBound } from './food-log-dates.js';
import { FOOD_LOG_NEEDS_CONTENT, FoodLogInputError } from './food-log.error.js';
import type {
  FoodLogEntryDraft,
  FoodLogEntryUpdate,
  FoodLogListFilter,
} from './food-log.js';

const TITLE_MAX = 200;
const NOTE_MAX = 2000;
const UNIT_MAX = 40;
const DECIMAL = /^\d{1,10}(\.\d{1,6})?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function readEntryDraft(
  record: Record<string, unknown>,
  actorUserId: string,
): FoodLogEntryDraft {
  if (!has(record, 'eatenAt')) {
    throw new FoodLogInputError('eatenAt is required.');
  }
  const recipeId = has(record, 'recipeId')
    ? readOptionalId(record.recipeId, 'Recipe id')
    : null;
  const foodId = has(record, 'foodId')
    ? readOptionalId(record.foodId, 'Food id')
    : null;
  const title = has(record, 'title')
    ? readOptionalText(record.title, 'Title', TITLE_MAX)
    : null;
  assertFoodLogContent(recipeId, foodId, title);
  const servings = has(record, 'servings')
    ? readOptionalDecimal(record.servings, 'Servings')
    : recipeId === null
      ? null
      : '1';
  const quantity = has(record, 'quantity')
    ? readOptionalDecimal(record.quantity, 'Quantity')
    : null;
  const unit = has(record, 'unit')
    ? readOptionalText(record.unit, 'Unit', UNIT_MAX)
    : null;
  assertFoodMeasure(foodId, quantity, unit);
  return {
    userId: has(record, 'userId')
      ? readId(record.userId, 'User id')
      : actorUserId,
    eatenAt: parseEatenAt(record.eatenAt),
    recipeId,
    foodId,
    title,
    servings,
    quantity,
    unit,
    note: has(record, 'note')
      ? readOptionalText(record.note, 'Note', NOTE_MAX)
      : null,
    createdById: actorUserId,
  };
}

export function readEntryUpdate(
  record: Record<string, unknown>,
): FoodLogEntryUpdate {
  const update: FoodLogEntryUpdate = {};
  if (has(record, 'userId')) {
    update.userId = readId(record.userId, 'User id');
  }
  if (has(record, 'eatenAt')) {
    update.eatenAt = parseEatenAt(record.eatenAt);
  }
  if (has(record, 'recipeId')) {
    update.recipeId = readOptionalId(record.recipeId, 'Recipe id');
  }
  if (has(record, 'foodId')) {
    update.foodId = readOptionalId(record.foodId, 'Food id');
  }
  if (has(record, 'title')) {
    update.title = readOptionalText(record.title, 'Title', TITLE_MAX);
  }
  if (has(record, 'servings')) {
    update.servings = readOptionalDecimal(record.servings, 'Servings');
  }
  if (has(record, 'quantity')) {
    update.quantity = readOptionalDecimal(record.quantity, 'Quantity');
  }
  if (has(record, 'unit')) {
    update.unit = readOptionalText(record.unit, 'Unit', UNIT_MAX);
  }
  if (has(record, 'note')) {
    update.note = readOptionalText(record.note, 'Note', NOTE_MAX);
  }
  if (Object.keys(update).length === 0) {
    throw new FoodLogInputError(
      'Food log update must include a field to change.',
    );
  }
  return update;
}

export function readListFilter(
  record: Record<string, unknown>,
): FoodLogListFilter {
  const filter: FoodLogListFilter = {};
  if (has(record, 'userId') && record.userId !== undefined) {
    filter.userId = readId(queryValue(record.userId, 'userId'), 'User id');
  }
  if (has(record, 'start') && record.start !== undefined) {
    filter.start = parseListBound(
      queryValue(record.start, 'start'),
      'start',
      'start',
    );
  }
  if (has(record, 'end') && record.end !== undefined) {
    filter.end = parseListBound(queryValue(record.end, 'end'), 'end', 'end');
  }
  if (
    filter.start !== undefined &&
    filter.end !== undefined &&
    filter.start.getTime() > filter.end.getTime()
  ) {
    throw new FoodLogInputError('start must be on or before end.');
  }
  return filter;
}

export function readFoodLogId(id: string, label: string): string {
  return readId(id, label);
}

export function assertFoodLogContent(
  recipeId: string | null,
  foodId: string | null,
  title: string | null,
): void {
  if (recipeId === null && foodId === null && title === null) {
    throw new FoodLogInputError(FOOD_LOG_NEEDS_CONTENT);
  }
}

export function assertFoodMeasure(
  foodId: string | null,
  quantity: string | null,
  unit: string | null,
): void {
  if (foodId === null) {
    return;
  }
  if (quantity === null || unit === null) {
    throw new FoodLogInputError(
      'A food log entry for a food needs a quantity and a unit.',
    );
  }
}

export function rejectOutsideFields(
  record: Record<string, unknown>,
  allowed: readonly string[],
  label: string,
): void {
  const allowedSet = new Set(allowed);
  for (const key of Object.keys(record)) {
    if (!allowedSet.has(key)) {
      throw new FoodLogInputError(`${label} has an unknown field "${key}".`);
    }
  }
}

export function rejectRepeatedQuery(record: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(record)) {
    if (Array.isArray(value)) {
      throw new FoodLogInputError(`${key} must be sent once.`);
    }
  }
}

function queryValue(value: unknown, label: string): unknown {
  if (Array.isArray(value)) {
    throw new FoodLogInputError(`${label} must be sent once.`);
  }
  return value;
}

function readOptionalDecimal(value: unknown, label: string): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  return readPositiveDecimal(value, label);
}

function readPositiveDecimal(value: unknown, label: string): string {
  const source = decimalSource(value, label);
  if (!DECIMAL.test(source)) {
    throw new FoodLogInputError(
      `${label} must be a decimal with up to 10 digits and 6 decimal places.`,
    );
  }
  const canonical = canonicalInput(source);
  if (canonical === '0') {
    throw new FoodLogInputError(`${label} must be greater than zero.`);
  }
  return canonical;
}

function canonicalInput(source: string): string {
  const [wholeRaw, fractionRaw] = source.split('.');
  const whole = (wholeRaw ?? '0').replace(/^0+(?=\d)/, '');
  const fraction = (fractionRaw ?? '').replace(/0+$/, '');
  return fraction === '' ? whole : `${whole}.${fraction}`;
}

function decimalSource(value: unknown, label: string): string {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new FoodLogInputError(`${label} must be a finite number.`);
    }
    if (Object.is(value, -0)) {
      return '0';
    }
    return value.toString();
  }
  if (typeof value === 'string') {
    if (hasControlCharacter(value)) {
      throw new FoodLogInputError(
        `${label} cannot contain control characters.`,
      );
    }
    return value.trim();
  }
  throw new FoodLogInputError(`${label} must be a number or a decimal string.`);
}

function readOptionalId(value: unknown, label: string): string | null {
  if (value === null) {
    return null;
  }
  return readId(value, label);
}

function readId(value: unknown, label: string): string {
  if (typeof value !== 'string' || !UUID.test(value.trim())) {
    throw new FoodLogInputError(`${label} must be a UUID.`);
  }
  return value.trim().toLowerCase();
}

function readOptionalText(
  value: unknown,
  label: string,
  max: number,
): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string' || hasControlCharacter(value)) {
    throw new FoodLogInputError(`${label} must be text.`);
  }
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed === '') {
    return null;
  }
  if (trimmed.length > max) {
    throw new FoodLogInputError(`${label} must be ${max} characters or fewer.`);
  }
  return trimmed;
}

function has(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}
