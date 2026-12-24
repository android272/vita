import { hasControlCharacter } from '../../repository/plain-text.js';
import { assertDateRange, parseCalendarDate } from './meal-plan-dates.js';
import { MEAL_NEEDS_CONTENT, MealPlanInputError } from './meal-plan.error.js';
import type {
  MealPlanEntryDraft,
  MealPlanEntryMove,
  MealPlanEntryUpdate,
  MealSlotDraft,
  MealSlotUpdate,
} from './meal-plan.js';

const SLOT_NAME_MAX = 80;
const TITLE_MAX = 200;
const NOTE_MAX = 2000;
const SORT_LIMIT = 1_000_000;
const DECIMAL = /^\d{1,10}(\.\d{1,6})?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function readSlotDraft(record: Record<string, unknown>): MealSlotDraft {
  return {
    name: readRequiredText(record.name, 'Name', SLOT_NAME_MAX),
    sortOrder: has(record, 'sortOrder')
      ? readOptionalSort(record.sortOrder)
      : null,
  };
}

export function readSlotUpdate(
  record: Record<string, unknown>,
): MealSlotUpdate {
  const update: MealSlotUpdate = {};
  if (has(record, 'name')) {
    update.name = readRequiredText(record.name, 'Name', SLOT_NAME_MAX);
  }
  if (has(record, 'sortOrder')) {
    const sortOrder = readOptionalSort(record.sortOrder);
    if (sortOrder === null) {
      throw new MealPlanInputError('sortOrder must be a whole number.');
    }
    update.sortOrder = sortOrder;
  }
  if (Object.keys(update).length === 0) {
    throw new MealPlanInputError(
      'Meal slot update must include a field to change.',
    );
  }
  return update;
}

export function readEntryDraft(
  record: Record<string, unknown>,
): MealPlanEntryDraft {
  if (!has(record, 'date')) {
    throw new MealPlanInputError('Date is required.');
  }
  if (!has(record, 'slotId')) {
    throw new MealPlanInputError('Meal slot is required.');
  }
  const recipeId = has(record, 'recipeId')
    ? readOptionalId(record.recipeId, 'Recipe id')
    : null;
  const title = has(record, 'title')
    ? readOptionalText(record.title, 'Title', TITLE_MAX)
    : null;
  assertMealContent(recipeId, title);
  return {
    date: parseCalendarDate(record.date, 'Date'),
    slotId: readId(record.slotId, 'Meal slot'),
    recipeId,
    title,
    servings: has(record, 'servings')
      ? readPositiveDecimal(record.servings, 'Servings')
      : '1',
    note: has(record, 'note')
      ? readOptionalText(record.note, 'Note', NOTE_MAX)
      : null,
  };
}

export function readEntryUpdate(
  record: Record<string, unknown>,
): MealPlanEntryUpdate {
  const update: MealPlanEntryUpdate = {};
  if (has(record, 'date')) {
    update.date = parseCalendarDate(record.date, 'Date');
  }
  if (has(record, 'slotId')) {
    update.slotId = readId(record.slotId, 'Meal slot');
  }
  if (has(record, 'recipeId')) {
    update.recipeId = readOptionalId(record.recipeId, 'Recipe id');
  }
  if (has(record, 'title')) {
    update.title = readOptionalText(record.title, 'Title', TITLE_MAX);
  }
  if (has(record, 'servings')) {
    update.servings = readPositiveDecimal(record.servings, 'Servings');
  }
  if (has(record, 'note')) {
    update.note = readOptionalText(record.note, 'Note', NOTE_MAX);
  }
  if (Object.keys(update).length === 0) {
    throw new MealPlanInputError(
      'Meal plan update must include a field to change.',
    );
  }
  return update;
}

export function readEntryMove(
  record: Record<string, unknown>,
): MealPlanEntryMove {
  const move: MealPlanEntryMove = {};
  if (has(record, 'date')) {
    move.date = parseCalendarDate(record.date, 'Date');
  }
  if (has(record, 'slotId')) {
    move.slotId = readId(record.slotId, 'Meal slot');
  }
  if (move.date === undefined && move.slotId === undefined) {
    throw new MealPlanInputError('Move must include a date or a meal slot.');
  }
  return move;
}

export function readDateRange(record: Record<string, unknown>): {
  start: string;
  end: string;
} {
  if (!has(record, 'start') || record.start === '') {
    throw new MealPlanInputError('Start date is required.');
  }
  if (!has(record, 'end') || record.end === '') {
    throw new MealPlanInputError('End date is required.');
  }
  return assertDateRange(record.start, record.end);
}

export function readSubtractPantry(value: unknown): boolean {
  if (value === undefined) {
    return false;
  }
  if (typeof value !== 'boolean') {
    throw new MealPlanInputError('subtractPantry must be true or false.');
  }
  return value;
}

export function readWeekCopy(record: Record<string, unknown>): {
  sourceWeekStart: string;
  targetWeekStart: string;
} {
  if (!has(record, 'sourceWeekStart')) {
    throw new MealPlanInputError('Source week is required.');
  }
  if (!has(record, 'targetWeekStart')) {
    throw new MealPlanInputError('Target week is required.');
  }
  return {
    sourceWeekStart: parseCalendarDate(record.sourceWeekStart, 'Source week'),
    targetWeekStart: parseCalendarDate(record.targetWeekStart, 'Target week'),
  };
}

export function readMealPlanId(id: string, label: string): string {
  return readId(id, label);
}

export function assertMealContent(
  recipeId: string | null,
  title: string | null,
): void {
  if (recipeId === null && title === null) {
    throw new MealPlanInputError(MEAL_NEEDS_CONTENT);
  }
}

export function rejectOutsideFields(
  record: Record<string, unknown>,
  allowed: readonly string[],
  label: string,
): void {
  const names = new Set(allowed);
  const extras = Object.keys(record)
    .filter((key) => !names.has(key))
    .sort();
  if (extras.length > 0) {
    throw new MealPlanInputError(
      `${label} includes fields outside the request: ${extras.join(', ')}.`,
    );
  }
}

export function rejectRepeatedQuery(record: Record<string, unknown>): void {
  for (const value of Object.values(record)) {
    if (Array.isArray(value)) {
      throw new MealPlanInputError(
        'Meal plan query fields must be single values.',
      );
    }
  }
}

function readPositiveDecimal(value: unknown, label: string): string {
  const source = decimalSource(value, label);
  if (source.startsWith('-')) {
    throw new MealPlanInputError(`${label} cannot be negative.`);
  }
  if (!DECIMAL.test(source)) {
    throw new MealPlanInputError(
      `${label} must be a decimal with up to 10 digits and 6 decimal places.`,
    );
  }
  const canonical = canonicalInput(source);
  if (canonical === '0') {
    throw new MealPlanInputError(`${label} must be greater than zero.`);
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
      throw new MealPlanInputError(`${label} must be a finite number.`);
    }
    if (Object.is(value, -0)) {
      return '0';
    }
    return value.toString();
  }
  if (typeof value === 'string') {
    if (hasControlCharacter(value)) {
      throw new MealPlanInputError(
        `${label} cannot contain control characters.`,
      );
    }
    return value.trim();
  }
  throw new MealPlanInputError(
    `${label} must be a number or a decimal string.`,
  );
}

function readOptionalSort(value: unknown): number | null {
  if (value === undefined || value === null) {
    return null;
  }
  return readSortOrder(value);
}

function readSortOrder(value: unknown): number {
  if (typeof value === 'number' && Number.isInteger(value)) {
    return checkSort(value);
  }
  if (typeof value === 'string' && /^-?(0|[1-9]\d*)$/.test(value.trim())) {
    return checkSort(Number(value.trim()));
  }
  throw new MealPlanInputError('sortOrder must be a whole number.');
}

function checkSort(value: number): number {
  if (value < -SORT_LIMIT || value > SORT_LIMIT) {
    throw new MealPlanInputError(
      `sortOrder must be between -${SORT_LIMIT} and ${SORT_LIMIT}.`,
    );
  }
  return value;
}

function readOptionalId(value: unknown, label: string): string | null {
  if (value === null) {
    return null;
  }
  return readId(value, label);
}

function readId(value: unknown, label: string): string {
  if (typeof value !== 'string' || !UUID.test(value.trim())) {
    throw new MealPlanInputError(`${label} must be a UUID.`);
  }
  return value.trim().toLowerCase();
}

function readRequiredText(value: unknown, label: string, max: number): string {
  const text = readOptionalText(value, label, max);
  if (text === null) {
    throw new MealPlanInputError(`${label} is required.`);
  }
  return text;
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
    throw new MealPlanInputError(`${label} must be text.`);
  }
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed === '') {
    return null;
  }
  if (trimmed.length > max) {
    throw new MealPlanInputError(
      `${label} must be ${max} characters or fewer.`,
    );
  }
  return trimmed;
}

function has(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}
