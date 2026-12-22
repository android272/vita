import { isUnitId, listUnits, type UnitId } from '@vita/units';
import type { PantryDomain } from '@vita/types';
import { hasControlCharacter } from '../../repository/plain-text.js';
import {
  defaultPantryCategories,
  normalizePantryCategories,
  parseCategoryQuery,
} from './pantry-categories.js';
import { PantryInputError } from './pantry.error.js';
import {
  pantryNameKey,
  type PantryCategoryQuery,
  type PantryConsumeRequest,
  type PantryItemDraft,
  type PantryItemQuery,
  type PantryItemUpdate,
  type PantryLocationDraft,
  type PantryLocationUpdate,
} from './pantry.js';

const LOCATION_NAME_MAX = 80;
const ITEM_NAME_MAX = 200;
const SORT_LIMIT = 1_000_000;
const DAY_LIMIT = 3650;
const DECIMAL = /^\d{1,10}(\.\d{1,6})?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function readLocationDraft(
  record: Record<string, unknown>,
): PantryLocationDraft {
  return {
    name: readRequiredText(record.name, 'Name', LOCATION_NAME_MAX),
    sortOrder: has(record, 'sortOrder')
      ? readSortOrder(record.sortOrder)
      : null,
    parentId: has(record, 'parentId')
      ? readOptionalId(record.parentId, 'Parent')
      : null,
  };
}

export function readLocationUpdate(
  record: Record<string, unknown>,
): PantryLocationUpdate {
  const update: PantryLocationUpdate = {};
  if (has(record, 'name')) {
    update.name = readRequiredText(record.name, 'Name', LOCATION_NAME_MAX);
  }
  if (has(record, 'sortOrder')) {
    update.sortOrder = readSortOrder(record.sortOrder);
  }
  if (has(record, 'parentId')) {
    update.parentId = readOptionalId(record.parentId, 'Parent');
  }
  if (Object.keys(update).length === 0) {
    throw new PantryInputError(
      'Pantry location update must include a field to change.',
    );
  }
  return update;
}

export function readItemDraft(
  record: Record<string, unknown>,
): PantryItemDraft {
  const name = readRequiredText(record.name, 'Name', ITEM_NAME_MAX);
  return {
    locationId: readId(record.locationId, 'Location id'),
    foodId: has(record, 'foodId')
      ? readOptionalId(record.foodId, 'Food')
      : null,
    name,
    nameKey: pantryNameKey(name),
    quantity: readPositiveDecimal(record.quantity, 'Quantity'),
    unit: readUnit(record.unit),
    expiresAt: has(record, 'expiresAt') ? readDate(record.expiresAt) : null,
    lowStockThreshold: has(record, 'lowStockThreshold')
      ? readOptionalThreshold(record.lowStockThreshold)
      : null,
    categories: has(record, 'categories')
      ? readCategories(record.categories)
      : defaultPantryCategories(),
  };
}

export function readItemUpdate(
  record: Record<string, unknown>,
): PantryItemUpdate {
  const update: PantryItemUpdate = {};
  if (has(record, 'locationId')) {
    update.locationId = readId(record.locationId, 'Location id');
  }
  if (has(record, 'foodId')) {
    update.foodId = readOptionalId(record.foodId, 'Food');
  }
  if (has(record, 'name')) {
    const name = readRequiredText(record.name, 'Name', ITEM_NAME_MAX);
    update.name = name;
    update.nameKey = pantryNameKey(name);
  }
  if (has(record, 'quantity')) {
    update.quantity = readPositiveDecimal(record.quantity, 'Quantity');
  }
  if (has(record, 'unit')) {
    update.unit = readUnit(record.unit);
  }
  if (has(record, 'expiresAt')) {
    update.expiresAt = readDate(record.expiresAt);
  }
  if (has(record, 'lowStockThreshold')) {
    update.lowStockThreshold = readOptionalThreshold(record.lowStockThreshold);
  }
  if (has(record, 'categories')) {
    update.categories = readCategories(record.categories);
  }
  if (
    update.locationId === undefined &&
    update.foodId === undefined &&
    update.name === undefined &&
    update.quantity === undefined &&
    update.unit === undefined &&
    update.expiresAt === undefined &&
    update.lowStockThreshold === undefined &&
    update.categories === undefined
  ) {
    throw new PantryInputError(
      'Pantry item update must include a field to change.',
    );
  }
  return update;
}

export function readConsume(
  record: Record<string, unknown>,
): PantryConsumeRequest {
  return {
    quantity: readPositiveDecimal(record.quantity, 'Quantity'),
    unit: readUnit(record.unit),
  };
}

export function readItemQuery(
  record: Record<string, unknown>,
): PantryItemQuery {
  return {
    category: readCategoryFilter(record.category),
    locationId: has(record, 'locationId')
      ? readId(record.locationId, 'Location id')
      : null,
    expiringWithinDays: readDays(record.expiringWithinDays),
    lowStock: readLowStock(record.lowStock),
  };
}

export function readCategoryFilter(value: unknown): PantryCategoryQuery {
  if (value === undefined || value === null) {
    return parseCategoryQuery(null);
  }
  if (typeof value !== 'string' || hasControlCharacter(value)) {
    throw new PantryInputError('Category must be a string.');
  }
  return parseCategoryQuery(value);
}

export function readPantryId(id: string, label: string): string {
  return readId(id, label);
}

export function readMoveTarget(value: unknown): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  return readId(value, 'Move target');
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
    throw new PantryInputError(
      `${label} includes fields outside the request: ${extras.join(', ')}.`,
    );
  }
}

export function rejectRepeatedQuery(record: Record<string, unknown>): void {
  for (const value of Object.values(record)) {
    if (Array.isArray(value)) {
      throw new PantryInputError('Pantry query fields must be single values.');
    }
  }
}

function readCategories(value: unknown): PantryDomain[] {
  if (!Array.isArray(value)) {
    throw new PantryInputError('Categories must be an array.');
  }
  const categories: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || hasControlCharacter(item)) {
      throw new PantryInputError('Category must be a string.');
    }
    categories.push(item);
  }
  return normalizePantryCategories(categories);
}

function readOptionalThreshold(value: unknown): string | null {
  if (value === null) {
    return null;
  }
  return readNonNegativeDecimal(value, 'Low-stock threshold');
}

function readPositiveDecimal(value: unknown, label: string): string {
  const source = decimalSource(value, label);
  if (source.startsWith('-')) {
    throw new PantryInputError(`${label} cannot be negative.`);
  }
  if (!DECIMAL.test(source)) {
    throw new PantryInputError(
      `${label} must be a decimal with up to 10 digits and 6 decimal places.`,
    );
  }
  const canonical = canonicalInput(source);
  if (canonical === '0') {
    throw new PantryInputError(`${label} must be greater than zero.`);
  }
  return canonical;
}

function readNonNegativeDecimal(value: unknown, label: string): string {
  const source = decimalSource(value, label);
  if (source.startsWith('-')) {
    throw new PantryInputError(`${label} cannot be negative.`);
  }
  if (!DECIMAL.test(source)) {
    throw new PantryInputError(
      `${label} must be a decimal with up to 10 digits and 6 decimal places.`,
    );
  }
  return canonicalInput(source);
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
      throw new PantryInputError(`${label} must be a finite number.`);
    }
    if (Object.is(value, -0)) {
      return '0';
    }
    return value.toString();
  }
  if (typeof value === 'string') {
    if (hasControlCharacter(value)) {
      throw new PantryInputError(`${label} cannot contain control characters.`);
    }
    return value.trim();
  }
  throw new PantryInputError(`${label} must be a number or a decimal string.`);
}

function readUnit(value: unknown): string {
  if (typeof value !== 'string' || hasControlCharacter(value)) {
    throw new PantryInputError('Unit must be a unit from the units package.');
  }
  const unit = canonicalUnit(value);
  if (unit === null) {
    throw new PantryInputError('Unit must be a unit from the units package.');
  }
  return unit;
}

function canonicalUnit(value: string): UnitId | null {
  const trimmed = value.trim();
  if (isUnitId(trimmed)) {
    return trimmed;
  }
  const key = normalizeUnitName(trimmed);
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
    if (names.some((name) => normalizeUnitName(name) === key)) {
      return unit.id;
    }
  }
  return null;
}

function normalizeUnitName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replaceAll('.', ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function readDate(value: unknown): string | null {
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string' || hasControlCharacter(value)) {
    throw new PantryInputError('expiresAt must be a YYYY-MM-DD date or null.');
  }
  const iso = value.trim();
  const match = DATE.exec(iso);
  if (match === null) {
    throw new PantryInputError('expiresAt must be a YYYY-MM-DD date or null.');
  }
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  if (date.toISOString().slice(0, 10) !== iso) {
    throw new PantryInputError('expiresAt must be a YYYY-MM-DD date or null.');
  }
  return iso;
}

function readDays(value: unknown): number | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  const source =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && /^(0|[1-9]\d*)$/.test(value.trim())
        ? Number(value.trim())
        : null;
  if (source === null || !Number.isInteger(source)) {
    throw new PantryInputError(
      'expiringWithinDays must be a whole number of days.',
    );
  }
  if (source < 0 || source > DAY_LIMIT) {
    throw new PantryInputError(
      `expiringWithinDays must be between 0 and ${DAY_LIMIT}.`,
    );
  }
  return source;
}

function readLowStock(value: unknown): boolean {
  if (
    value === undefined ||
    value === null ||
    value === '' ||
    value === false
  ) {
    return false;
  }
  if (value === true || value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }
  throw new PantryInputError('lowStock must be true or false.');
}

function readSortOrder(value: unknown): number {
  if (typeof value === 'number' && Number.isInteger(value)) {
    return checkSort(value);
  }
  if (typeof value === 'string' && /^-?(0|[1-9]\d*)$/.test(value.trim())) {
    return checkSort(Number(value.trim()));
  }
  throw new PantryInputError('sortOrder must be a whole number.');
}

function checkSort(value: number): number {
  if (value < -SORT_LIMIT || value > SORT_LIMIT) {
    throw new PantryInputError(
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
    throw new PantryInputError(`${label} must be a UUID.`);
  }
  return value.trim().toLowerCase();
}

function readRequiredText(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || hasControlCharacter(value)) {
    throw new PantryInputError(`${label} must be text.`);
  }
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed === '') {
    throw new PantryInputError(`${label} is required.`);
  }
  if (trimmed.length > max) {
    throw new PantryInputError(`${label} must be ${max} characters or fewer.`);
  }
  return trimmed;
}

function has(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}
