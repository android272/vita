import { readClientHouseholdId } from '../../authorization/client-household.js';
import { RecipeInputError } from './recipe.error.js';
import type { RecipeCookMode } from '@vita/types';
import type { RecipeDraft, RecipeSearch, RecipeUpdate } from './recipe.js';
import {
  readDescription,
  readExtraTimeList,
  readHeadingList,
  readIngredientList,
  readMinutes,
  readSearchTag,
  readSearchText,
  readServings,
  readSourceUrl,
  readStepList,
  readTags,
  readTitle,
  readUnitSystem,
  rejectOutsideFields,
} from './recipe-validation.js';

const CREATE_KEYS = [
  'title',
  'description',
  'prepMinutes',
  'cookMinutes',
  'servings',
  'sourceUrl',
  'unitSystem',
  'tags',
  'ingredients',
  'steps',
  'ingredientHeadings',
  'stepHeadings',
  'extraTimes',
  'householdId',
] as const;

const UPDATE_KEYS = [
  'title',
  'description',
  'prepMinutes',
  'cookMinutes',
  'servings',
  'sourceUrl',
  'unitSystem',
  'tags',
  'ingredients',
  'steps',
  'ingredientHeadings',
  'stepHeadings',
  'extraTimes',
  'householdId',
] as const;

const SEARCH_KEYS = ['q', 'tag', 'maxTotalMinutes', 'householdId'] as const;

const NUTRITION_KEYS = ['servings', 'householdId'] as const;

const COOK_KEYS = [
  'servings',
  'mode',
  'confirm',
  'createFoodLog',
  'householdId',
] as const;

const RECORD_COOKED_KEYS = ['cookedAt', 'householdId'] as const;

const RECIPE_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ParsedRecipeCreate {
  draft: RecipeDraft;
  clientHouseholdId?: string;
}

export interface ParsedRecipeUpdate {
  update: RecipeUpdate;
  clientHouseholdId?: string;
}

export interface ParsedRecipeSearch {
  filter: RecipeSearch;
  clientHouseholdId?: string;
}

export function parseCreateRecipe(body: unknown): ParsedRecipeCreate {
  const record = requireObject(body, 'Recipe body must be a JSON object.');
  rejectOutsideFields(record, CREATE_KEYS, 'Recipe body');
  const ingredients = readIngredientList(
    record.ingredients === undefined ? [] : record.ingredients,
  );
  const steps = readStepList(record.steps === undefined ? [] : record.steps);
  const draft: RecipeDraft = {
    title: readTitle(record.title),
    description: readDescription(optional(record, 'description')),
    prepMinutes: readMinutes(optional(record, 'prepMinutes'), 'Prep time'),
    cookMinutes: readMinutes(optional(record, 'cookMinutes'), 'Cook time'),
    servings: readServings(record.servings),
    sourceUrl: readSourceUrl(optional(record, 'sourceUrl')),
    unitSystem: readUnitSystem(optional(record, 'unitSystem')),
    tags: readTags(record.tags === undefined ? [] : record.tags),
    ingredients,
    steps,
    ingredientHeadings: readHeadingList(
      record.ingredientHeadings === undefined ? [] : record.ingredientHeadings,
      ingredients.length,
      'Ingredient',
    ),
    stepHeadings: readHeadingList(
      record.stepHeadings === undefined ? [] : record.stepHeadings,
      steps.length,
      'Step',
    ),
    extraTimes: readExtraTimeList(
      record.extraTimes === undefined ? [] : record.extraTimes,
    ),
  };
  return { draft, ...claim(record) };
}

export function parseUpdateRecipe(body: unknown): ParsedRecipeUpdate {
  const record = requireObject(body, 'Recipe body must be a JSON object.');
  rejectOutsideFields(record, UPDATE_KEYS, 'Recipe body');
  const update: RecipeUpdate = {};
  if (has(record, 'title')) {
    update.title = readTitle(record.title);
  }
  if (has(record, 'description')) {
    update.description = readDescription(record.description);
  }
  if (has(record, 'prepMinutes')) {
    update.prepMinutes = readMinutes(record.prepMinutes, 'Prep time');
  }
  if (has(record, 'cookMinutes')) {
    update.cookMinutes = readMinutes(record.cookMinutes, 'Cook time');
  }
  if (has(record, 'servings')) {
    update.servings = readServings(record.servings);
  }
  if (has(record, 'sourceUrl')) {
    update.sourceUrl = readSourceUrl(record.sourceUrl);
  }
  if (has(record, 'unitSystem')) {
    update.unitSystem = readUnitSystem(record.unitSystem);
  }
  if (has(record, 'tags')) {
    update.tags = readTags(record.tags);
  }
  if (has(record, 'ingredients')) {
    update.ingredients = readIngredientList(record.ingredients);
  }
  if (has(record, 'steps')) {
    update.steps = readStepList(record.steps);
  }
  if (has(record, 'ingredientHeadings')) {
    update.ingredientHeadings = readHeadingList(
      record.ingredientHeadings,
      update.ingredients === undefined ? undefined : update.ingredients.length,
      'Ingredient',
    );
  } else if (has(record, 'ingredients')) {
    update.ingredientHeadings = [];
  }
  if (has(record, 'stepHeadings')) {
    update.stepHeadings = readHeadingList(
      record.stepHeadings,
      update.steps === undefined ? undefined : update.steps.length,
      'Step',
    );
  } else if (has(record, 'steps')) {
    update.stepHeadings = [];
  }
  if (has(record, 'extraTimes')) {
    update.extraTimes = readExtraTimeList(record.extraTimes);
  }
  if (Object.keys(update).length === 0) {
    throw new RecipeInputError('Recipe update must include a field to change.');
  }
  return { update, ...claim(record) };
}

export function parseRecipeSearch(query: {
  [key: string]: unknown;
}): ParsedRecipeSearch {
  const record = requireObject(query, 'Recipe search must be a query.');
  for (const value of Object.values(record)) {
    if (Array.isArray(value)) {
      throw new RecipeInputError('Recipe search fields must be single values.');
    }
  }
  rejectOutsideFields(record, SEARCH_KEYS, 'Recipe search');
  const max = record.maxTotalMinutes;
  const filter: RecipeSearch = {
    query: readSearchText(record.q),
    tag: readSearchTag(record.tag),
    maxTotalMinutes:
      max === undefined
        ? null
        : requireMaxMinutes(readMinutes(max, 'Max total time')),
  };
  return { filter, ...claim(record) };
}

export interface ParsedNutritionQuery {
  clientHouseholdId?: string;
  /** Set when the client sent `servings`. That value replaces the stored divisor. */
  servings?: string;
}

/**
 * `GET /recipes/:id/nutrition` query.
 * `servings`, when present, is the per-serving divisor and is not stored.
 */
export function parseNutritionQuery(query: {
  [key: string]: unknown;
}): ParsedNutritionQuery {
  const record = requireObject(query, 'Nutrition query must be a query.');
  for (const value of Object.values(record)) {
    if (Array.isArray(value)) {
      throw new RecipeInputError(
        'Nutrition query fields must be single values.',
      );
    }
  }
  rejectOutsideFields(record, NUTRITION_KEYS, 'Nutrition query');
  const parsed: ParsedNutritionQuery = { ...claim(record) };
  if (record.servings !== undefined) {
    parsed.servings = readServings(record.servings);
  }
  return parsed;
}

export interface ParsedRecipeCook {
  servings: string;
  mode: RecipeCookMode;
  createFoodLog: boolean;
  clientHouseholdId?: string;
}

/**
 * `POST /recipes/:id/cook`.
 * Preview is the default. `confirm: true` applies. `mode` and `confirm`
 * must agree when both are sent.
 */
export function parseCookRecipe(body: unknown): ParsedRecipeCook {
  const record = requireObject(body, 'Cook body must be a JSON object.');
  rejectOutsideFields(record, COOK_KEYS, 'Cook body');
  const servings = readServings(record.servings);
  const mode = readCookMode(record);
  const createFoodLog = readOptionalBoolean(
    record.createFoodLog,
    'createFoodLog',
  );
  if (createFoodLog && mode === 'preview') {
    throw new RecipeInputError(
      'A Food Log entry is created only when cooking is applied.',
    );
  }
  return { servings, mode, createFoodLog, ...claim(record) };
}

export interface ParsedRecipeRecordCooked {
  cookedAt?: Date;
  clientHouseholdId?: string;
}

/**
 * `POST /recipes/:id/cooked`.
 * An omitted `cookedAt` means the current time. A supplied value must be a
 * valid ISO-8601 timestamp that is not in the future.
 */
export function parseRecordCooked(body: unknown): ParsedRecipeRecordCooked {
  if (body === undefined || body === null || body === '') {
    return {};
  }
  const record = requireObject(body, 'Cooked body must be a JSON object.');
  rejectOutsideFields(record, RECORD_COOKED_KEYS, 'Cooked body');
  const parsed: ParsedRecipeRecordCooked = { ...claim(record) };
  if (record.cookedAt !== undefined && record.cookedAt !== null) {
    parsed.cookedAt = readCookedAt(record.cookedAt);
  }
  return parsed;
}

export function parseRecipeId(id: string): string {
  if (!RECIPE_ID.test(id)) {
    throw new RecipeInputError('Recipe id must be a UUID.');
  }
  return id.toLowerCase();
}

function requireMaxMinutes(value: number | null): number {
  if (value === null) {
    throw new RecipeInputError(
      'Max total time must be a whole number of minutes or null.',
    );
  }
  return value;
}

function claim(record: Record<string, unknown>): {
  clientHouseholdId?: string;
} {
  const household = readClientHouseholdId(record);
  return household.supplied ? { clientHouseholdId: household.householdId } : {};
}

function optional(record: Record<string, unknown>, key: string): unknown {
  return record[key] === undefined ? null : record[key];
}

function has(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function readCookMode(record: Record<string, unknown>): RecipeCookMode {
  const mode = record.mode;
  const confirm = record.confirm;
  if (mode !== undefined && mode !== 'preview' && mode !== 'apply') {
    throw new RecipeInputError('mode must be preview or apply.');
  }
  if (confirm !== undefined && typeof confirm !== 'boolean') {
    throw new RecipeInputError('confirm must be true or false.');
  }
  if (mode === 'apply' && confirm === false) {
    throw new RecipeInputError('confirm and mode do not agree.');
  }
  if (mode === 'preview' && confirm === true) {
    throw new RecipeInputError('confirm and mode do not agree.');
  }
  if (mode === 'apply' || confirm === true) {
    return 'apply';
  }
  return 'preview';
}

function readOptionalBoolean(value: unknown, label: string): boolean {
  if (value === undefined) {
    return false;
  }
  if (typeof value !== 'boolean') {
    throw new RecipeInputError(`${label} must be true or false.`);
  }
  return value;
}

function requireObject(
  value: unknown,
  message: string,
): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new RecipeInputError(message);
  }
  return value as Record<string, unknown>;
}

function readCookedAt(value: unknown): Date {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new RecipeInputError(
      'cookedAt must be an ISO-8601 timestamp or omitted.',
    );
  }
  const cookedAt = new Date(value);
  if (Number.isNaN(cookedAt.getTime())) {
    throw new RecipeInputError(
      'cookedAt must be an ISO-8601 timestamp or omitted.',
    );
  }
  if (cookedAt.getTime() > Date.now()) {
    throw new RecipeInputError('cookedAt cannot be in the future.');
  }
  return cookedAt;
}
