import type {
  CopyMealPlanWeekRequest,
  CopyMealPlanWeekResponse,
  CreateMealPlanEntryRequest,
  CreateMealSlotRequest,
  GenerateShoppingListFromMealPlanRequest,
  GenerateShoppingListFromMealPlanResponse,
  MealPlanEntryResponse,
  MealPlanRangeResponse,
  MealPlanRecipeSummary,
  MealSlotListResponse,
  MealSlotResponse,
  MoveMealPlanEntryRequest,
  UpdateMealPlanEntryRequest,
  UpdateMealSlotRequest,
} from '@vita/types';
import { ApiClientError, isAbortError } from './api-error.js';
import { parseShoppingItem } from './shopping-client.js';

type FetchImpl = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface MealPlanClientDeps {
  baseUrl: string;
  fetchImpl: FetchImpl;
}

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DECIMAL = /^\d{1,10}(\.\d{1,6})?$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const CONNECTION_URL = /(postgres(?:ql)?|redis):\/\/\S+/gi;
const TITLE_MAX = 200;
const NOTE_MAX = 2000;
const SLOT_NAME_MAX = 80;

export function createMealPlanClient(deps: MealPlanClientDeps): {
  listMealPlan: (
    start: string,
    end: string,
    signal?: AbortSignal,
  ) => Promise<MealPlanRangeResponse>;
  listMealSlots: (signal?: AbortSignal) => Promise<MealSlotListResponse>;
  createMealSlot: (
    input: CreateMealSlotRequest,
    signal?: AbortSignal,
  ) => Promise<MealSlotResponse>;
  updateMealSlot: (
    id: string,
    input: UpdateMealSlotRequest,
    signal?: AbortSignal,
  ) => Promise<MealSlotResponse>;
  deleteMealSlot: (id: string, signal?: AbortSignal) => Promise<void>;
  createMealPlanEntry: (
    input: CreateMealPlanEntryRequest,
    signal?: AbortSignal,
  ) => Promise<MealPlanEntryResponse>;
  updateMealPlanEntry: (
    id: string,
    input: UpdateMealPlanEntryRequest,
    signal?: AbortSignal,
  ) => Promise<MealPlanEntryResponse>;
  moveMealPlanEntry: (
    id: string,
    input: MoveMealPlanEntryRequest,
    signal?: AbortSignal,
  ) => Promise<MealPlanEntryResponse>;
  deleteMealPlanEntry: (id: string, signal?: AbortSignal) => Promise<void>;
  copyMealPlanWeek: (
    input: CopyMealPlanWeekRequest,
    signal?: AbortSignal,
  ) => Promise<CopyMealPlanWeekResponse>;
  generateShoppingListFromMealPlan: (
    input: GenerateShoppingListFromMealPlanRequest,
    signal?: AbortSignal,
  ) => Promise<GenerateShoppingListFromMealPlanResponse>;
} {
  return {
    async listMealPlan(start, end, signal) {
      const range = dateRange(deps.baseUrl, start, end);
      const params = new URLSearchParams({
        start: range.start,
        end: range.end,
      });
      return readJson(
        deps,
        `/meal-plan?${params.toString()}`,
        'GET /meal-plan',
        { method: 'GET', signal },
        parseRange,
      );
    },

    async listMealSlots(signal) {
      return readJson(
        deps,
        '/meal-plan/slots',
        'GET /meal-plan/slots',
        { method: 'GET', signal },
        parseSlotList,
      );
    },

    async createMealSlot(input, signal) {
      return readJson(
        deps,
        '/meal-plan/slots',
        'POST /meal-plan/slots',
        {
          method: 'POST',
          body: JSON.stringify(slotCreateBody(deps.baseUrl, input)),
          signal,
        },
        (body, url, status) =>
          parseSlot(body, 'POST /meal-plan/slots', url, status),
      );
    },

    async updateMealSlot(id, input, signal) {
      const path = `/meal-plan/slots/${mealPlanId(deps.baseUrl, id, 'Meal slot')}`;
      return readJson(
        deps,
        path,
        'PATCH /meal-plan/slots/:id',
        {
          method: 'PATCH',
          body: JSON.stringify(slotUpdateBody(deps.baseUrl, input)),
          signal,
        },
        (body, url, status) =>
          parseSlot(body, 'PATCH /meal-plan/slots/:id', url, status),
      );
    },

    async deleteMealSlot(id, signal) {
      const path = `/meal-plan/slots/${mealPlanId(deps.baseUrl, id, 'Meal slot')}`;
      await readEmpty(deps, path, 'DELETE /meal-plan/slots/:id', {
        method: 'DELETE',
        signal,
      });
    },

    async createMealPlanEntry(input, signal) {
      return readJson(
        deps,
        '/meal-plan/entries',
        'POST /meal-plan/entries',
        {
          method: 'POST',
          body: JSON.stringify(entryCreateBody(deps.baseUrl, input)),
          signal,
        },
        (body, url, status) =>
          parseEntry(body, 'POST /meal-plan/entries', url, status),
      );
    },

    async updateMealPlanEntry(id, input, signal) {
      const path = `/meal-plan/entries/${mealPlanId(deps.baseUrl, id, 'Meal')}`;
      return readJson(
        deps,
        path,
        'PATCH /meal-plan/entries/:id',
        {
          method: 'PATCH',
          body: JSON.stringify(entryUpdateBody(deps.baseUrl, input)),
          signal,
        },
        (body, url, status) =>
          parseEntry(body, 'PATCH /meal-plan/entries/:id', url, status),
      );
    },

    async moveMealPlanEntry(id, input, signal) {
      const path = `/meal-plan/entries/${mealPlanId(deps.baseUrl, id, 'Meal')}/move`;
      return readJson(
        deps,
        path,
        'POST /meal-plan/entries/:id/move',
        {
          method: 'POST',
          body: JSON.stringify(entryMoveBody(deps.baseUrl, input)),
          signal,
        },
        (body, url, status) =>
          parseEntry(body, 'POST /meal-plan/entries/:id/move', url, status),
      );
    },

    async deleteMealPlanEntry(id, signal) {
      const path = `/meal-plan/entries/${mealPlanId(deps.baseUrl, id, 'Meal')}`;
      await readEmpty(deps, path, 'DELETE /meal-plan/entries/:id', {
        method: 'DELETE',
        signal,
      });
    },

    async copyMealPlanWeek(input, signal) {
      return readJson(
        deps,
        '/meal-plan/copy-week',
        'POST /meal-plan/copy-week',
        {
          method: 'POST',
          body: JSON.stringify(copyWeekBody(deps.baseUrl, input)),
          signal,
        },
        parseCopyWeek,
      );
    },

    async generateShoppingListFromMealPlan(input, signal) {
      return readJson(
        deps,
        '/meal-plan/generate-shopping-list',
        'POST /meal-plan/generate-shopping-list',
        {
          method: 'POST',
          body: JSON.stringify(generateShoppingBody(deps.baseUrl, input)),
          signal,
        },
        parseGenerateShopping,
      );
    },
  };
}

function slotCreateBody(
  baseUrl: string,
  input: CreateMealSlotRequest,
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    name: requiredText(baseUrl, input.name, 'Name', SLOT_NAME_MAX),
  };
  if (input.sortOrder !== undefined && input.sortOrder !== null) {
    body.sortOrder = sortOrder(baseUrl, input.sortOrder);
  }
  return body;
}

function slotUpdateBody(
  baseUrl: string,
  input: UpdateMealSlotRequest,
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (input.name !== undefined) {
    body.name = requiredText(baseUrl, input.name, 'Name', SLOT_NAME_MAX);
  }
  if (input.sortOrder !== undefined) {
    body.sortOrder = sortOrder(baseUrl, input.sortOrder);
  }
  if (Object.keys(body).length === 0) {
    throw clientError(
      baseUrl,
      '/meal-plan/slots',
      'Meal slot update must include a field to change.',
    );
  }
  return body;
}

function entryCreateBody(
  baseUrl: string,
  input: CreateMealPlanEntryRequest,
): Record<string, unknown> {
  const recipeId =
    input.recipeId === undefined || input.recipeId === null
      ? null
      : mealPlanId(baseUrl, input.recipeId, 'Recipe');
  const title =
    input.title === undefined || input.title === null
      ? null
      : optionalText(baseUrl, input.title, 'Title', TITLE_MAX);
  if (recipeId === null && title === null) {
    throw clientError(
      baseUrl,
      '/meal-plan/entries',
      'A meal needs a recipe or a title.',
    );
  }
  const body: Record<string, unknown> = {
    date: calendarDate(baseUrl, input.date, 'Date'),
    slotId: mealPlanId(baseUrl, input.slotId, 'Meal slot'),
  };
  if (recipeId !== null) {
    body.recipeId = recipeId;
  }
  if (title !== null) {
    body.title = title;
  }
  if (input.servings !== undefined) {
    body.servings = positiveDecimal(
      baseUrl,
      String(input.servings),
      'Servings',
    );
  }
  if (input.note !== undefined) {
    body.note =
      input.note === null
        ? null
        : optionalText(baseUrl, input.note, 'Note', NOTE_MAX);
  }
  return body;
}

function entryUpdateBody(
  baseUrl: string,
  input: UpdateMealPlanEntryRequest,
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (input.date !== undefined) {
    body.date = calendarDate(baseUrl, input.date, 'Date');
  }
  if (input.slotId !== undefined) {
    body.slotId = mealPlanId(baseUrl, input.slotId, 'Meal slot');
  }
  if (input.recipeId !== undefined) {
    body.recipeId =
      input.recipeId === null
        ? null
        : mealPlanId(baseUrl, input.recipeId, 'Recipe');
  }
  if (input.title !== undefined) {
    body.title =
      input.title === null
        ? null
        : optionalText(baseUrl, input.title, 'Title', TITLE_MAX);
  }
  if (input.servings !== undefined) {
    body.servings = positiveDecimal(
      baseUrl,
      String(input.servings),
      'Servings',
    );
  }
  if (input.note !== undefined) {
    body.note =
      input.note === null
        ? null
        : optionalText(baseUrl, input.note, 'Note', NOTE_MAX);
  }
  if (Object.keys(body).length === 0) {
    throw clientError(
      baseUrl,
      '/meal-plan/entries',
      'Meal update must include a field to change.',
    );
  }
  return body;
}

function entryMoveBody(
  baseUrl: string,
  input: MoveMealPlanEntryRequest,
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (input.date !== undefined) {
    body.date = calendarDate(baseUrl, input.date, 'Date');
  }
  if (input.slotId !== undefined) {
    body.slotId = mealPlanId(baseUrl, input.slotId, 'Meal slot');
  }
  if (Object.keys(body).length === 0) {
    throw clientError(
      baseUrl,
      '/meal-plan/entries',
      'Move must include a date or a meal slot.',
    );
  }
  return body;
}

function copyWeekBody(
  baseUrl: string,
  input: CopyMealPlanWeekRequest,
): Record<string, unknown> {
  const sourceWeekStart = calendarDate(
    baseUrl,
    input.sourceWeekStart,
    'Source week',
  );
  const targetWeekStart = calendarDate(
    baseUrl,
    input.targetWeekStart,
    'Target week',
  );
  if (sourceWeekStart === targetWeekStart) {
    throw clientError(
      baseUrl,
      '/meal-plan/copy-week',
      'Source week and target week must be different.',
    );
  }
  return { sourceWeekStart, targetWeekStart };
}

function generateShoppingBody(
  baseUrl: string,
  input: GenerateShoppingListFromMealPlanRequest,
): Record<string, unknown> {
  const range = dateRange(baseUrl, input.start, input.end);
  const body: Record<string, unknown> = {
    listId: mealPlanId(baseUrl, input.listId, 'Shopping list'),
    start: range.start,
    end: range.end,
  };
  if (input.subtractPantry !== undefined) {
    body.subtractPantry = input.subtractPantry;
  }
  return body;
}

function parseRange(
  body: unknown,
  url: string,
  status: number,
): MealPlanRangeResponse {
  const label = 'GET /meal-plan';
  const record = objectBody(body, label, url, status);
  if (!Array.isArray(record.slots) || !Array.isArray(record.entries)) {
    throw parseError(
      label,
      url,
      status,
      'returned slots or entries that are not a list.',
    );
  }
  return {
    start: readDate(record, 'start', label, url, status),
    end: readDate(record, 'end', label, url, status),
    slots: record.slots.map((entry) => parseSlot(entry, label, url, status)),
    entries: record.entries.map((entry) =>
      parseEntry(entry, label, url, status),
    ),
  };
}

function parseSlotList(
  body: unknown,
  url: string,
  status: number,
): MealSlotListResponse {
  const label = 'GET /meal-plan/slots';
  const record = objectBody(body, label, url, status);
  if (!Array.isArray(record.slots)) {
    throw parseError(label, url, status, 'returned slots that are not a list.');
  }
  return {
    slots: record.slots.map((entry) => parseSlot(entry, label, url, status)),
  };
}

function parseCopyWeek(
  body: unknown,
  url: string,
  status: number,
): CopyMealPlanWeekResponse {
  const label = 'POST /meal-plan/copy-week';
  const record = objectBody(body, label, url, status);
  if (!Array.isArray(record.copied)) {
    throw parseError(
      label,
      url,
      status,
      'returned copied meals that are not a list.',
    );
  }
  return {
    sourceWeekStart: readDate(record, 'sourceWeekStart', label, url, status),
    targetWeekStart: readDate(record, 'targetWeekStart', label, url, status),
    copied: record.copied.map((entry) => parseEntry(entry, label, url, status)),
  };
}

function parseGenerateShopping(
  body: unknown,
  url: string,
  status: number,
): GenerateShoppingListFromMealPlanResponse {
  const label = 'POST /meal-plan/generate-shopping-list';
  const record = objectBody(body, label, url, status);
  if (typeof record.subtractPantry !== 'boolean') {
    throw parseError(
      label,
      url,
      status,
      'returned subtractPantry that is not true or false.',
    );
  }
  if (typeof record.created !== 'boolean') {
    throw parseError(
      label,
      url,
      status,
      'returned created that is not true or false.',
    );
  }
  if (!Array.isArray(record.items)) {
    throw parseError(label, url, status, 'returned items that are not a list.');
  }
  return {
    listId: readId(record, 'listId', label, url, status),
    start: readDate(record, 'start', label, url, status),
    end: readDate(record, 'end', label, url, status),
    subtractPantry: record.subtractPantry,
    created: record.created,
    items: record.items.map((entry) =>
      parseShoppingItem(entry, label, url, status),
    ),
  };
}

function parseSlot(
  value: unknown,
  label: string,
  url: string,
  status: number,
): MealSlotResponse {
  const record = objectBody(value, label, url, status);
  return {
    id: readId(record, 'id', label, url, status),
    householdId: readString(record, 'householdId', label, url, status),
    name: readString(record, 'name', label, url, status),
    sortOrder: readInteger(record, 'sortOrder', label, url, status),
    createdById: readNullableString(record, 'createdById', label, url, status),
    createdAt: readString(record, 'createdAt', label, url, status),
    updatedAt: readString(record, 'updatedAt', label, url, status),
  };
}

function parseEntry(
  value: unknown,
  label: string,
  url: string,
  status: number,
): MealPlanEntryResponse {
  const record = objectBody(value, label, url, status);
  return {
    id: readId(record, 'id', label, url, status),
    householdId: readString(record, 'householdId', label, url, status),
    date: readDate(record, 'date', label, url, status),
    slotId: readId(record, 'slotId', label, url, status),
    recipeId: readNullableId(record, 'recipeId', label, url, status),
    recipe: parseRecipeSummary(record.recipe, label, url, status),
    title: readNullableString(record, 'title', label, url, status),
    servings: readString(record, 'servings', label, url, status),
    note: readNullableString(record, 'note', label, url, status),
    createdById: readNullableString(record, 'createdById', label, url, status),
    createdAt: readString(record, 'createdAt', label, url, status),
    updatedAt: readString(record, 'updatedAt', label, url, status),
  };
}

function parseRecipeSummary(
  value: unknown,
  label: string,
  url: string,
  status: number,
): MealPlanRecipeSummary | null {
  if (value === null) {
    return null;
  }
  const record = objectBody(value, label, url, status);
  return {
    id: readId(record, 'id', label, url, status),
    title: readString(record, 'title', label, url, status),
    servings: readString(record, 'servings', label, url, status),
    moduleId: readString(record, 'moduleId', label, url, status),
  };
}

function dateRange(
  baseUrl: string,
  start: string,
  end: string,
): { start: string; end: string } {
  return {
    start: calendarDate(baseUrl, start, 'Start date'),
    end: calendarDate(baseUrl, end, 'End date'),
  };
}

function calendarDate(baseUrl: string, value: string, label: string): string {
  const trimmed = value.trim();
  const match = DATE.exec(trimmed);
  if (match === null) {
    throw clientError(baseUrl, '/meal-plan', `${label} must be YYYY-MM-DD.`);
  }
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  if (date.toISOString().slice(0, 10) !== trimmed) {
    throw clientError(baseUrl, '/meal-plan', `${label} must be YYYY-MM-DD.`);
  }
  return trimmed;
}

function mealPlanId(baseUrl: string, id: string, label: string): string {
  if (!ID.test(id)) {
    throw clientError(
      baseUrl,
      '/meal-plan',
      `${label} id "${id}" must be a UUID.`,
    );
  }
  return id;
}

function requiredText(
  baseUrl: string,
  value: string,
  label: string,
  max: number,
): string {
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed === '') {
    throw clientError(baseUrl, '/meal-plan', `${label} is required.`);
  }
  if (trimmed.length > max) {
    throw clientError(
      baseUrl,
      '/meal-plan',
      `${label} must be ${max} characters or fewer.`,
    );
  }
  return trimmed;
}

function optionalText(
  baseUrl: string,
  value: string,
  label: string,
  max: number,
): string | null {
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed === '') {
    return null;
  }
  if (trimmed.length > max) {
    throw clientError(
      baseUrl,
      '/meal-plan',
      `${label} must be ${max} characters or fewer.`,
    );
  }
  return trimmed;
}

function positiveDecimal(
  baseUrl: string,
  value: string,
  label: string,
): string {
  const trimmed = value.trim();
  if (!DECIMAL.test(trimmed) || trimmed === '0' || /^0\.0+$/.test(trimmed)) {
    throw clientError(
      baseUrl,
      '/meal-plan',
      `${label} must be a positive number with up to 6 decimal places.`,
    );
  }
  return trimmed;
}

function sortOrder(baseUrl: string, value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 1_000_000) {
    throw clientError(
      baseUrl,
      '/meal-plan/slots',
      'Sort order must be a whole number from 0 through 1000000.',
    );
  }
  return value;
}

function clientError(
  baseUrl: string,
  path: string,
  message: string,
): ApiClientError {
  return new ApiClientError(message, {
    status: null,
    url: `${baseUrl}${path}`,
  });
}

function parseError(
  label: string,
  url: string,
  status: number,
  detail: string,
): ApiClientError {
  return new ApiClientError(`${label} ${detail}`, { status, url });
}

function objectBody(
  value: unknown,
  label: string,
  url: string,
  status: number,
): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw parseError(
      label,
      url,
      status,
      'returned a body that is not an object.',
    );
  }
  return value as Record<string, unknown>;
}

function readString(
  record: Record<string, unknown>,
  key: string,
  label: string,
  url: string,
  status: number,
): string {
  const value = record[key];
  if (typeof value !== 'string') {
    throw parseError(label, url, status, `returned ${key} that is not text.`);
  }
  return value;
}

function readNullableString(
  record: Record<string, unknown>,
  key: string,
  label: string,
  url: string,
  status: number,
): string | null {
  const value = record[key];
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw parseError(
      label,
      url,
      status,
      `returned ${key} that is not text or null.`,
    );
  }
  return value;
}

function readId(
  record: Record<string, unknown>,
  key: string,
  label: string,
  url: string,
  status: number,
): string {
  const value = readString(record, key, label, url, status);
  if (!ID.test(value)) {
    throw parseError(label, url, status, `returned ${key} that is not a UUID.`);
  }
  return value;
}

function readNullableId(
  record: Record<string, unknown>,
  key: string,
  label: string,
  url: string,
  status: number,
): string | null {
  const value = record[key];
  if (value === null) {
    return null;
  }
  return readId(record, key, label, url, status);
}

function readDate(
  record: Record<string, unknown>,
  key: string,
  label: string,
  url: string,
  status: number,
): string {
  const value = readString(record, key, label, url, status);
  const match = DATE.exec(value);
  if (match === null) {
    throw parseError(
      label,
      url,
      status,
      `returned ${key} that is not YYYY-MM-DD.`,
    );
  }
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  if (date.toISOString().slice(0, 10) !== value) {
    throw parseError(
      label,
      url,
      status,
      `returned ${key} that is not YYYY-MM-DD.`,
    );
  }
  return value;
}

function readInteger(
  record: Record<string, unknown>,
  key: string,
  label: string,
  url: string,
  status: number,
): number {
  const value = record[key];
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw parseError(
      label,
      url,
      status,
      `returned ${key} that is not a whole number.`,
    );
  }
  return value;
}

async function readJson<T>(
  deps: MealPlanClientDeps,
  path: string,
  label: string,
  init: { method: string; body?: string; signal?: AbortSignal },
  parse: (body: unknown, url: string, status: number) => T,
): Promise<T> {
  const url = `${deps.baseUrl}${path}`;
  const response = await request(deps, url, {
    method: init.method,
    headers:
      init.body === undefined
        ? { Accept: 'application/json' }
        : {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
    credentials: 'include',
    cache: 'no-store',
    body: init.body,
    signal: init.signal,
  });
  if (!response.ok) {
    const detail = await readErrorDetail(response);
    throw new ApiClientError(`${label} failed (${response.status})${detail}.`, {
      status: response.status,
      url,
    });
  }
  try {
    return parse(await response.json(), url, response.status);
  } catch (error: unknown) {
    if (error instanceof ApiClientError || isAbortError(error)) {
      throw error;
    }
    throw new ApiClientError(`${label} returned a body that is not JSON.`, {
      status: response.status,
      url,
      cause: error,
    });
  }
}

async function readEmpty(
  deps: MealPlanClientDeps,
  path: string,
  label: string,
  init: { method: string; signal?: AbortSignal },
): Promise<void> {
  const url = `${deps.baseUrl}${path}`;
  const response = await request(deps, url, {
    method: init.method,
    headers: { Accept: 'application/json' },
    credentials: 'include',
    cache: 'no-store',
    signal: init.signal,
  });
  if (!response.ok) {
    const detail = await readErrorDetail(response);
    throw new ApiClientError(`${label} failed (${response.status})${detail}.`, {
      status: response.status,
      url,
    });
  }
}

async function request(
  deps: MealPlanClientDeps,
  url: string,
  init: RequestInit,
): Promise<Response> {
  try {
    return await deps.fetchImpl(url, init);
  } catch (error: unknown) {
    if (isAbortError(error)) {
      throw error;
    }
    throw new ApiClientError(`Could not reach the Vita API at ${url}.`, {
      status: null,
      url,
      cause: error,
    });
  }
}

async function readErrorDetail(response: Response): Promise<string> {
  let text: string;
  try {
    text = await response.text();
  } catch {
    return '';
  }
  const trimmed = text.trim();
  if (trimmed === '') {
    return '';
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    const message = nestMessage(parsed);
    if (message !== undefined) {
      return `: ${redactSecrets(message)}`;
    }
  } catch {
    // The body is not JSON. Fall through to clipped text.
  }
  return `: ${redactSecrets(trimmed).slice(0, 200)}`;
}

function nestMessage(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null || !('message' in value)) {
    return undefined;
  }
  const message = value.message;
  if (typeof message === 'string' && message.trim() !== '') {
    return message.trim();
  }
  if (Array.isArray(message)) {
    const parts = message.filter(
      (entry): entry is string =>
        typeof entry === 'string' && entry.trim() !== '',
    );
    if (parts.length > 0) {
      return parts.join(', ');
    }
  }
  return undefined;
}

function redactSecrets(value: string): string {
  return value.replace(CONNECTION_URL, (_match, scheme: string) => {
    return `${scheme.toLowerCase()}://***`;
  });
}
