import { isModuleId } from '@vita/contracts';
import {
  isShoppingItemGroupBy,
  isShoppingItemSource,
  isShoppingVisibility,
  type ShoppingItemSource,
  type ShoppingVisibility,
} from '@vita/types';
import { isUnitId, listUnits, type UnitId } from '@vita/units';
import { hasControlCharacter } from '../../repository/plain-text.js';
import { ShoppingInputError } from './shopping.error.js';
import {
  SHOPPING_MODULE_ID,
  shoppingNameKey,
  type ShoppingCheckOff,
  type ShoppingItemDraft,
  type ShoppingItemQuery,
  type ShoppingItemUpdate,
  type ShoppingListDraft,
  type ShoppingListUpdate,
} from './shopping.js';

const LIST_NAME_MAX = 80;
const ITEM_NAME_MAX = 200;
const STORE_MAX = 80;
const CATEGORY_MAX = 80;
const DECIMAL = /^\d{1,10}(\.\d{1,6})?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function readListDraft(
  record: Record<string, unknown>,
): ShoppingListDraft {
  return { name: readRequiredText(record.name, 'Name', LIST_NAME_MAX) };
}

export function readListUpdate(
  record: Record<string, unknown>,
): ShoppingListUpdate {
  const update: ShoppingListUpdate = {};
  if (has(record, 'name')) {
    update.name = readRequiredText(record.name, 'Name', LIST_NAME_MAX);
  }
  if (Object.keys(update).length === 0) {
    throw new ShoppingInputError(
      'Shopping list update must include a field to change.',
    );
  }
  return update;
}

export function readItemDraft(
  record: Record<string, unknown>,
  listId: string,
): ShoppingItemDraft {
  const name = readRequiredText(record.name, 'Name', ITEM_NAME_MAX);
  const visibility = has(record, 'visibility')
    ? readVisibility(record.visibility)
    : 'HOUSEHOLD';
  const visibleUserIds = has(record, 'visibleUserIds')
    ? readUserIds(record.visibleUserIds)
    : [];
  assertVisibleUsers(visibility, visibleUserIds, has(record, 'visibleUserIds'));
  return {
    listId,
    foodId: has(record, 'foodId')
      ? readOptionalId(record.foodId, 'Food')
      : null,
    name,
    nameKey: shoppingNameKey(name),
    quantity: has(record, 'quantity')
      ? readOptionalQuantity(record.quantity)
      : null,
    unit: has(record, 'unit') ? readOptionalUnit(record.unit) : null,
    source: has(record, 'source') ? readSource(record.source) : 'MANUAL',
    sourceModule: has(record, 'sourceModule')
      ? readSourceModule(record.sourceModule)
      : SHOPPING_MODULE_ID,
    store: has(record, 'store')
      ? readOptionalLabel(record.store, 'Store')
      : null,
    category: has(record, 'category')
      ? readOptionalLabel(record.category, 'Category')
      : null,
    visibility,
    visibleUserIds,
  };
}

export function readItemUpdate(
  record: Record<string, unknown>,
): ShoppingItemUpdate {
  const update: ShoppingItemUpdate = {};
  if (has(record, 'name')) {
    const name = readRequiredText(record.name, 'Name', ITEM_NAME_MAX);
    update.name = name;
    update.nameKey = shoppingNameKey(name);
  }
  if (has(record, 'foodId')) {
    update.foodId = readOptionalId(record.foodId, 'Food');
  }
  if (has(record, 'quantity')) {
    update.quantity = readOptionalQuantity(record.quantity);
  }
  if (has(record, 'unit')) {
    update.unit = readOptionalUnit(record.unit);
  }
  if (has(record, 'store')) {
    update.store = readOptionalLabel(record.store, 'Store');
  }
  if (has(record, 'category')) {
    update.category = readOptionalLabel(record.category, 'Category');
  }
  if (has(record, 'visibility')) {
    update.visibility = readVisibility(record.visibility);
  }
  if (has(record, 'visibleUserIds')) {
    update.visibleUserIds = readUserIds(record.visibleUserIds);
  }
  if (Object.keys(update).length === 0) {
    throw new ShoppingInputError(
      'Shopping item update must include a field to change.',
    );
  }
  return update;
}

export function readItemQuery(
  record: Record<string, unknown>,
): ShoppingItemQuery {
  return {
    store: has(record, 'store')
      ? readOptionalLabel(queryValue(record.store), 'Store')
      : null,
    groupBy: has(record, 'groupBy')
      ? readGroupBy(queryValue(record.groupBy))
      : null,
  };
}

export function readCheckOff(
  record: Record<string, unknown>,
): ShoppingCheckOff {
  return {
    skipPantryRestock: has(record, 'skipPantryRestock')
      ? readBoolean(record.skipPantryRestock, 'skipPantryRestock')
      : false,
    restockLocationId: has(record, 'restockLocationId')
      ? readOptionalId(record.restockLocationId, 'Location')
      : null,
    expiryDate: has(record, 'expiryDate')
      ? readOptionalDate(record.expiryDate)
      : null,
  };
}

export function readShoppingId(value: string, label: string): string {
  return readId(value, label);
}

export function rejectOutsideFields(
  record: Record<string, unknown>,
  allowed: readonly string[],
  label: string,
): void {
  const names = new Set(allowed);
  const extra = Object.keys(record)
    .filter((key) => !names.has(key))
    .sort();
  if (extra.length > 0) {
    throw new ShoppingInputError(
      `${label} includes fields outside the contract: ${extra.join(', ')}.`,
    );
  }
}

export function rejectRepeatedQuery(record: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(record)) {
    if (Array.isArray(value)) {
      throw new ShoppingInputError(`${key} must be a single value.`);
    }
  }
}

export function assertVisibleUsers(
  visibility: ShoppingVisibility,
  visibleUserIds: readonly string[],
  provided: boolean,
): void {
  if (
    visibility !== 'SELECTED_USERS' &&
    provided &&
    visibleUserIds.length > 0
  ) {
    throw new ShoppingInputError(
      'visibleUserIds is only used with SELECTED_USERS visibility.',
    );
  }
}

function readVisibility(value: unknown): ShoppingVisibility {
  if (typeof value !== 'string' || !isShoppingVisibility(value)) {
    throw new ShoppingInputError(
      'visibility must be HOUSEHOLD, PRIVATE, or SELECTED_USERS.',
    );
  }
  return value;
}

function readSource(value: unknown): ShoppingItemSource {
  if (typeof value !== 'string' || !isShoppingItemSource(value)) {
    throw new ShoppingInputError('source must be MANUAL or MEAL_PLAN.');
  }
  return value;
}

function readSourceModule(value: unknown): string {
  if (typeof value !== 'string' || !isModuleId(value.trim())) {
    throw new ShoppingInputError(
      'sourceModule must be a registered module id.',
    );
  }
  return value.trim();
}

function readGroupBy(value: unknown): 'store' | 'category' {
  if (typeof value !== 'string' || !isShoppingItemGroupBy(value)) {
    throw new ShoppingInputError('groupBy must be store or category.');
  }
  return value;
}

function readUserIds(value: unknown): string[] {
  if (!Array.isArray(value)) {
    throw new ShoppingInputError(
      'visibleUserIds must be an array of user ids.',
    );
  }
  const ids = value.map((entry, index) =>
    readId(entry, `visibleUserIds[${index}]`),
  );
  return [...new Set(ids)];
}

function readOptionalQuantity(value: unknown): string | null {
  if (value === null) {
    return null;
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return readOptionalQuantity(String(value));
  }
  if (typeof value !== 'string' || !DECIMAL.test(value.trim())) {
    throw new ShoppingInputError(
      'Quantity must be a positive number or a decimal string.',
    );
  }
  const trimmed = value.trim();
  if (trimmed === '0' || /^0\.0+$/.test(trimmed)) {
    throw new ShoppingInputError('Quantity must be greater than zero.');
  }
  return trimmed;
}

function readOptionalUnit(value: unknown): string | null {
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string' || hasControlCharacter(value)) {
    throw new ShoppingInputError('Unit must be a unit from the units package.');
  }
  const unit = canonicalUnit(value);
  if (unit === null) {
    throw new ShoppingInputError('Unit must be a unit from the units package.');
  }
  return unit;
}

function canonicalUnit(value: string): UnitId | null {
  const trimmed = value.trim();
  if (isUnitId(trimmed)) {
    return trimmed;
  }
  const key = trimmed.toLowerCase().replace(/[\s_]+/g, '');
  if (key === '') {
    return null;
  }
  for (const unit of listUnits()) {
    const names = [
      unit.id,
      unit.symbol,
      unit.singular,
      unit.plural,
      ...unit.aliases,
    ];
    if (
      names.some((name) => name.toLowerCase().replace(/[\s_]+/g, '') === key)
    ) {
      return unit.id;
    }
  }
  return null;
}

function readOptionalLabel(value: unknown, label: string): string | null {
  if (value === null || value === '') {
    return null;
  }
  return readRequiredText(
    value,
    label,
    label === 'Store' ? STORE_MAX : CATEGORY_MAX,
  );
}

function readOptionalId(value: unknown, label: string): string | null {
  if (value === null) {
    return null;
  }
  return readId(value, label);
}

function readId(value: unknown, label: string): string {
  if (typeof value !== 'string' || !UUID.test(value.trim())) {
    throw new ShoppingInputError(`${label} must be a UUID.`);
  }
  return value.trim().toLowerCase();
}

function readRequiredText(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || hasControlCharacter(value)) {
    throw new ShoppingInputError(`${label} must be text.`);
  }
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed === '') {
    throw new ShoppingInputError(`${label} is required.`);
  }
  if (trimmed.length > max) {
    throw new ShoppingInputError(
      `${label} must be ${max} characters or fewer.`,
    );
  }
  return trimmed;
}

function queryValue(value: unknown): unknown {
  return value;
}

function has(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function readBoolean(value: unknown, label: string): boolean {
  if (typeof value !== 'boolean') {
    throw new ShoppingInputError(`${label} must be a boolean.`);
  }
  return value;
}

function readOptionalDate(value: unknown): string | null {
  if (value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ShoppingInputError('expiryDate must be a YYYY-MM-DD date.');
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw new ShoppingInputError('expiryDate must be a YYYY-MM-DD date.');
  }
  return value;
}
