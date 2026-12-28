import {
  KitchenAmountError,
  parseIngredientAmount,
  type ParsedKitchenAmount,
} from '@vita/core';
import { isUnitId, listUnits, type UnitId } from '@vita/units';
import { hasControlCharacter } from '../../repository/plain-text.js';
import { RecipeInputError } from './recipe.error.js';
import type {
  RecipeDraft,
  RecipeExtraTimeDraft,
  RecipeHeadingDraft,
  RecipeIngredientDraft,
  RecipeStepDraft,
  RecipeUnitSystem,
  RecipeUpdate,
} from './recipe.js';
import {
  canonicalSubRecipeUnit,
  isSubRecipeUnit,
} from './recipe-sub-recipe.js';

const TITLE_MAX = 200;
const DESCRIPTION_MAX = 8000;
const NAME_MAX = 200;
const NOTE_MAX = 500;
const STEP_MAX = 2000;
const URL_MAX = 2000;
const TAG_MAX = 40;
const QUERY_MAX = 200;
const MAX_TAGS = 20;
const MAX_INGREDIENTS = 100;
const MAX_STEPS = 100;
const MAX_HEADINGS = 50;
const HEADING_MAX = 200;
const MAX_EXTRA_TIMES = 20;
const EXTRA_TIME_NAME_MAX = 40;
const MINUTES_MAX = 10_080;
const DECIMAL = /^\d{1,10}(\.\d{1,6})?$/;
const FOOD_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizeRecipeDraft(draft: RecipeDraft): RecipeDraft {
  return {
    title: readTitle(draft.title),
    description: readDescription(draft.description),
    prepMinutes: readMinutes(draft.prepMinutes, 'Prep time'),
    cookMinutes: readMinutes(draft.cookMinutes, 'Cook time'),
    servings: readServings(draft.servings),
    sourceUrl: readSourceUrl(draft.sourceUrl),
    unitSystem: readUnitSystem(draft.unitSystem),
    tags: readTags(draft.tags),
    ingredients: draft.ingredients.map((ingredient) =>
      normalizeIngredientDraft(ingredient),
    ),
    steps: readStepList(draft.steps),
    ingredientHeadings: readHeadingList(
      draft.ingredientHeadings ?? [],
      draft.ingredients.length,
      'Ingredient',
    ),
    stepHeadings: readHeadingList(
      draft.stepHeadings ?? [],
      draft.steps.length,
      'Step',
    ),
    extraTimes: readExtraTimeList(draft.extraTimes ?? []),
  };
}

export function normalizeRecipeUpdate(update: RecipeUpdate): RecipeUpdate {
  const normalized: RecipeUpdate = {};
  if (update.title !== undefined) {
    normalized.title = readTitle(update.title);
  }
  if (update.description !== undefined) {
    normalized.description = readDescription(update.description);
  }
  if (update.prepMinutes !== undefined) {
    normalized.prepMinutes = readMinutes(update.prepMinutes, 'Prep time');
  }
  if (update.cookMinutes !== undefined) {
    normalized.cookMinutes = readMinutes(update.cookMinutes, 'Cook time');
  }
  if (update.servings !== undefined) {
    normalized.servings = readServings(update.servings);
  }
  if (update.sourceUrl !== undefined) {
    normalized.sourceUrl = readSourceUrl(update.sourceUrl);
  }
  if (update.unitSystem !== undefined) {
    normalized.unitSystem = readUnitSystem(update.unitSystem);
  }
  if (update.tags !== undefined) {
    normalized.tags = readTags(update.tags);
  }
  if (update.ingredients !== undefined) {
    normalized.ingredients = update.ingredients.map((ingredient) =>
      normalizeIngredientDraft(ingredient),
    );
  }
  if (update.steps !== undefined) {
    normalized.steps = readStepList(update.steps);
  }
  if (update.ingredientHeadings !== undefined) {
    const ingredientCount =
      normalized.ingredients === undefined
        ? undefined
        : normalized.ingredients.length;
    normalized.ingredientHeadings = readHeadingList(
      update.ingredientHeadings,
      ingredientCount,
      'Ingredient',
    );
  } else if (normalized.ingredients !== undefined) {
    normalized.ingredientHeadings = [];
  }
  if (update.stepHeadings !== undefined) {
    const stepCount =
      normalized.steps === undefined ? undefined : normalized.steps.length;
    normalized.stepHeadings = readHeadingList(
      update.stepHeadings,
      stepCount,
      'Step',
    );
  } else if (normalized.steps !== undefined) {
    normalized.stepHeadings = [];
  }
  if (update.extraTimes !== undefined) {
    normalized.extraTimes = readExtraTimeList(update.extraTimes);
  }
  if (Object.keys(normalized).length === 0) {
    throw new RecipeInputError('Recipe update must include a field to change.');
  }
  return normalized;
}

export function readTitle(value: unknown): string {
  return readRequiredText(value, 'Title', TITLE_MAX);
}

export function readDescription(value: unknown): string | null {
  return readOptionalText(value, 'Description', DESCRIPTION_MAX);
}

export function readServings(value: unknown): string {
  return readPositiveDecimal(value, 'Servings');
}

export function readQuantity(value: unknown): string {
  return readIngredientAmount(value).quantity;
}

export function readIngredientAmount(value: unknown): ParsedKitchenAmount {
  try {
    return parseIngredientAmount(value, 'Quantity');
  } catch (error: unknown) {
    if (error instanceof KitchenAmountError) {
      throw new RecipeInputError(error.message);
    }
    throw error;
  }
}

export function readMinutes(value: unknown, label: string): number | null {
  if (value === null) {
    return null;
  }
  if (typeof value === 'string' && /^(0|[1-9]\d*)$/.test(value.trim())) {
    return checkMinutes(Number(value.trim()), label);
  }
  if (typeof value === 'number') {
    if (!Number.isInteger(value)) {
      throw new RecipeInputError(
        `${label} must be a whole number of minutes or null.`,
      );
    }
    return checkMinutes(value, label);
  }
  throw new RecipeInputError(
    `${label} must be a whole number of minutes or null.`,
  );
}

export function readUnit(value: unknown): string {
  if (typeof value !== 'string' || hasControlCharacter(value)) {
    throw new RecipeInputError(
      'Ingredient unit must be a unit from the units package.',
    );
  }
  const unit = canonicalUnit(value);
  if (unit === null) {
    throw new RecipeInputError(
      'Ingredient unit must be a unit from the units package.',
    );
  }
  return unit;
}

export function readIngredientUnit(
  value: unknown,
  subRecipeId: string | null,
): string {
  if (subRecipeId === null) {
    const unit = readUnit(value);
    if (
      isSubRecipeUnit(unit) ||
      canonicalSubRecipeUnit(String(value)) !== null
    ) {
      throw new RecipeInputError(
        'Batch and serving units are only used for a sub-recipe ingredient.',
      );
    }
    return unit;
  }
  if (typeof value !== 'string' || hasControlCharacter(value)) {
    throw new RecipeInputError(
      'A sub-recipe ingredient must use batch or serving.',
    );
  }
  const unit = canonicalSubRecipeUnit(value);
  if (unit === null) {
    throw new RecipeInputError(
      'A sub-recipe ingredient must use batch or serving.',
    );
  }
  return unit;
}

export function readSourceUrl(value: unknown): string | null {
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string' || hasControlCharacter(value)) {
    throw new RecipeInputError('Source URL must be an http or https URL.');
  }
  const trimmed = value.trim();
  if (trimmed === '') {
    return null;
  }
  if (trimmed.length > URL_MAX) {
    throw new RecipeInputError(
      `Source URL must be ${URL_MAX} characters or fewer.`,
    );
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new RecipeInputError('Source URL must be an http or https URL.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new RecipeInputError('Source URL must be an http or https URL.');
  }
  return trimmed;
}

export function readUnitSystem(value: unknown): RecipeUnitSystem | null {
  if (value === null) {
    return null;
  }
  if (value === 'IMPERIAL' || value === 'METRIC') {
    return value;
  }
  throw new RecipeInputError('unitSystem must be IMPERIAL, METRIC, or null.');
}

export function readTags(value: unknown): string[] {
  if (!Array.isArray(value)) {
    throw new RecipeInputError('Tags must be an array.');
  }
  if (value.length > MAX_TAGS) {
    throw new RecipeInputError(`A recipe can have at most ${MAX_TAGS} tags.`);
  }
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const item of value) {
    const tag = readRequiredText(item, 'Tag', TAG_MAX);
    const key = tag.toLowerCase();
    if (seen.has(key)) {
      throw new RecipeInputError(`Tag "${tag}" is duplicated.`);
    }
    seen.add(key);
    tags.push(tag);
  }
  return tags;
}

export function readSearchText(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string' || hasControlCharacter(value)) {
    throw new RecipeInputError('Search text must be a string.');
  }
  const trimmed = value.trim();
  if (trimmed === '') {
    return null;
  }
  if (trimmed.length > QUERY_MAX) {
    throw new RecipeInputError(
      `Search text must be ${QUERY_MAX} characters or fewer.`,
    );
  }
  return trimmed;
}

export function readSearchTag(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  return readRequiredText(value, 'Tag', TAG_MAX);
}

export function readIngredientList(value: unknown): RecipeIngredientDraft[] {
  if (!Array.isArray(value)) {
    throw new RecipeInputError('Ingredients must be an array.');
  }
  if (value.length > MAX_INGREDIENTS) {
    throw new RecipeInputError(
      `A recipe can have at most ${MAX_INGREDIENTS} ingredients.`,
    );
  }
  return value.map((item) => readIngredient(item));
}

export function readStepList(value: unknown): RecipeStepDraft[] {
  if (!Array.isArray(value)) {
    throw new RecipeInputError('Steps must be an array.');
  }
  if (value.length > MAX_STEPS) {
    throw new RecipeInputError(`A recipe can have at most ${MAX_STEPS} steps.`);
  }
  return value.map((item) => readStep(item));
}

export function readExtraTimeList(value: unknown): RecipeExtraTimeDraft[] {
  if (!Array.isArray(value)) {
    throw new RecipeInputError('Extra times must be an array.');
  }
  if (value.length > MAX_EXTRA_TIMES) {
    throw new RecipeInputError(
      `A recipe can have at most ${MAX_EXTRA_TIMES} extra times.`,
    );
  }
  return value.map((item) => readExtraTime(item));
}

export function readHeadingList(
  value: unknown,
  rowCount: number | undefined,
  label: 'Ingredient' | 'Step',
): RecipeHeadingDraft[] {
  if (!Array.isArray(value)) {
    throw new RecipeInputError(`${label} headings must be an array.`);
  }
  if (value.length > MAX_HEADINGS) {
    throw new RecipeInputError(
      `A recipe can have at most ${MAX_HEADINGS} ${label.toLowerCase()} headings.`,
    );
  }
  return value.map((item) => readHeading(item, rowCount, label));
}

export function assertHeadingIndexes(
  headings: readonly RecipeHeadingDraft[],
  rowCount: number,
  label: 'Ingredient' | 'Step',
): void {
  for (const heading of headings) {
    if (heading.beforeIndex > rowCount) {
      throw new RecipeInputError(
        `${label} heading position must be between 0 and ${rowCount}.`,
      );
    }
  }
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

function readIngredient(value: unknown): RecipeIngredientDraft {
  const record = requireRecord(value, 'Ingredient must be a JSON object.');
  rejectOutsideFields(
    record,
    ['quantity', 'unit', 'foodId', 'subRecipeId', 'name', 'note'],
    'Ingredient',
  );
  const foodId = readFoodId(record.foodId);
  const subRecipeId = readSubRecipeId(record.subRecipeId);
  assertIngredientLink(foodId, subRecipeId);
  return ingredientDraftFromAmount(readIngredientAmount(record.quantity), {
    unit: readIngredientUnit(record.unit, subRecipeId),
    foodId,
    subRecipeId,
    name: readRequiredText(record.name, 'Ingredient name', NAME_MAX),
    note: readOptionalText(record.note, 'Ingredient note', NOTE_MAX),
  });
}

function normalizeIngredientDraft(
  ingredient: RecipeIngredientDraft,
): RecipeIngredientDraft {
  const source = ingredient.quantityDisplay ?? ingredient.quantity;
  const foodId = readFoodId(ingredient.foodId);
  const subRecipeId = readSubRecipeId(ingredient.subRecipeId);
  assertIngredientLink(foodId, subRecipeId);
  return ingredientDraftFromAmount(readIngredientAmount(source), {
    unit: readIngredientUnit(ingredient.unit, subRecipeId),
    foodId,
    subRecipeId,
    name: readRequiredText(ingredient.name, 'Ingredient name', NAME_MAX),
    note: readOptionalText(ingredient.note, 'Ingredient note', NOTE_MAX),
  });
}

function ingredientDraftFromAmount(
  amount: ParsedKitchenAmount,
  rest: {
    unit: string;
    foodId: string | null;
    subRecipeId: string | null;
    name: string;
    note: string | null;
  },
): RecipeIngredientDraft {
  return {
    quantity: amount.quantity,
    quantityDisplay: amount.display,
    quantityFormat: amount.format,
    quantityNumerator: amount.numerator,
    quantityDenominator: amount.denominator,
    unit: rest.unit,
    foodId: rest.foodId,
    subRecipeId: rest.subRecipeId,
    name: rest.name,
    note: rest.note,
  };
}

function readStep(value: unknown): RecipeStepDraft {
  const record = requireRecord(value, 'Step must be a JSON object.');
  rejectOutsideFields(record, ['text'], 'Step');
  return { text: readRequiredText(record.text, 'Step text', STEP_MAX) };
}

function readExtraTime(value: unknown): RecipeExtraTimeDraft {
  const record = requireRecord(value, 'Extra time must be a JSON object.');
  rejectOutsideFields(record, ['name', 'minutes'], 'Extra time');
  const minutes = readMinutes(record.minutes, 'Extra time');
  if (minutes === null) {
    throw new RecipeInputError('Extra time must be a whole number of minutes.');
  }
  return {
    name: readRequiredText(record.name, 'Extra time name', EXTRA_TIME_NAME_MAX),
    minutes,
  };
}

function readHeading(
  value: unknown,
  rowCount: number | undefined,
  label: 'Ingredient' | 'Step',
): RecipeHeadingDraft {
  const record = requireRecord(
    value,
    `${label} heading must be a JSON object.`,
  );
  rejectOutsideFields(record, ['name', 'beforeIndex'], `${label} heading`);
  const beforeIndex = readBeforeIndex(record.beforeIndex, rowCount, label);
  return {
    name: readRequiredText(record.name, `${label} heading`, HEADING_MAX),
    beforeIndex,
  };
}

function readBeforeIndex(
  value: unknown,
  rowCount: number | undefined,
  label: 'Ingredient' | 'Step',
): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new RecipeInputError(
      `${label} heading position must be a whole number of 0 or more.`,
    );
  }
  if (rowCount !== undefined && value > rowCount) {
    throw new RecipeInputError(
      `${label} heading position must be between 0 and ${rowCount}.`,
    );
  }
  return value;
}

function readFoodId(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string' || !FOOD_ID.test(value)) {
    throw new RecipeInputError('Ingredient food id must be a UUID.');
  }
  return value.toLowerCase();
}

function readSubRecipeId(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string' || !FOOD_ID.test(value)) {
    throw new RecipeInputError('Sub-recipe id must be a UUID.');
  }
  return value.toLowerCase();
}

function assertIngredientLink(
  foodId: string | null,
  subRecipeId: string | null,
): void {
  if (foodId !== null && subRecipeId !== null) {
    throw new RecipeInputError(
      'An ingredient cannot link both a food and a sub-recipe.',
    );
  }
}

function readPositiveDecimal(value: unknown, label: string): string {
  const source = decimalSource(value, label);
  if (source.startsWith('-')) {
    throw new RecipeInputError(`${label} cannot be negative.`);
  }
  if (!DECIMAL.test(source)) {
    throw new RecipeInputError(
      `${label} must be a decimal with up to 10 digits and 6 decimal places.`,
    );
  }
  const [wholeRaw, fractionRaw] = source.split('.');
  const whole = (wholeRaw ?? '0').replace(/^0+(?=\d)/, '');
  const fraction = (fractionRaw ?? '').replace(/0+$/, '');
  const canonical = fraction === '' ? whole : `${whole}.${fraction}`;
  if (canonical === '0') {
    throw new RecipeInputError(`${label} must be greater than zero.`);
  }
  return canonical;
}

function decimalSource(value: unknown, label: string): string {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new RecipeInputError(`${label} must be a finite number.`);
    }
    if (Object.is(value, -0)) {
      return '0';
    }
    return value.toString();
  }
  if (typeof value === 'string') {
    if (hasControlCharacter(value)) {
      throw new RecipeInputError(`${label} cannot contain control characters.`);
    }
    return value.trim();
  }
  throw new RecipeInputError(`${label} must be a number or a decimal string.`);
}

function checkMinutes(value: number, label: string): number {
  if (value < 0 || value > MINUTES_MAX) {
    throw new RecipeInputError(
      `${label} must be a whole number of minutes from 0 to ${MINUTES_MAX}.`,
    );
  }
  return value;
}

function readRequiredText(value: unknown, label: string, max: number): string {
  const text = readOptionalText(value, label, max);
  if (text === null) {
    throw new RecipeInputError(`${label} is required.`);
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
  if (typeof value !== 'string') {
    throw new RecipeInputError(`${label} must be text.`);
  }
  if (hasControlCharacter(value)) {
    throw new RecipeInputError(`${label} cannot contain control characters.`);
  }
  const trimmed = value.trim();
  if (trimmed === '') {
    return null;
  }
  if (trimmed.length > max) {
    throw new RecipeInputError(`${label} must be ${max} characters or fewer.`);
  }
  return trimmed;
}

function requireRecord(
  value: unknown,
  message: string,
): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new RecipeInputError(message);
  }
  return value as Record<string, unknown>;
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
  if (extras.includes('moduleId')) {
    throw new RecipeInputError('moduleId is assigned by the recipe service.');
  }
  if (extras.length > 0) {
    throw new RecipeInputError(
      `${label} includes fields outside the request: ${extras.join(', ')}.`,
    );
  }
}
