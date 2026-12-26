import {
  FOOD_LOG_NUTRITION_SOURCES,
  FOOD_LOG_NUTRITION_STATUSES,
  isFileAssetStatus,
  readNutrientDisplayMetadata,
  type FoodLogEntryResponse,
  type FoodLogFoodSummary,
  type FoodLogListResponse,
  type FoodLogNutrientTotal,
  type FoodLogNutritionIssue,
  type FoodLogNutritionSnapshot,
  type FoodLogNutritionSource,
  type FoodLogNutritionStatus,
  type FoodLogPhoto,
  type FoodLogRecipeSummary,
  type FoodLogTotalsEntry,
  type FoodLogTotalsResponse,
  type FoodLogUpdateInput,
  type FoodLogWriteInput,
} from '@vita/types';
import { ApiClientError, isAbortError } from './api-error.js';

type FetchImpl = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface FoodLogClientDeps {
  baseUrl: string;
  fetchImpl: FetchImpl;
}

export interface FoodLogListQuery {
  userId?: string;
  start?: string;
  end?: string;
}

export interface FoodLogTotalsQuery {
  date: string;
  userId?: string;
}

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const CONNECTION_URL = /(postgres(?:ql)?|redis):\/\/\S+/gi;

export function createFoodLogClient(deps: FoodLogClientDeps): {
  listFoodLog: (
    query?: FoodLogListQuery,
    signal?: AbortSignal,
  ) => Promise<FoodLogListResponse>;
  getFoodLogTotals: (
    query: FoodLogTotalsQuery,
    signal?: AbortSignal,
  ) => Promise<FoodLogTotalsResponse>;
  getFoodLogEntry: (
    id: string,
    signal?: AbortSignal,
  ) => Promise<FoodLogEntryResponse>;
  createFoodLogEntry: (
    input: FoodLogWriteInput,
    signal?: AbortSignal,
  ) => Promise<FoodLogEntryResponse>;
  updateFoodLogEntry: (
    id: string,
    input: FoodLogUpdateInput,
    signal?: AbortSignal,
  ) => Promise<FoodLogEntryResponse>;
  deleteFoodLogEntry: (id: string, signal?: AbortSignal) => Promise<void>;
  attachFoodLogPhoto: (
    id: string,
    file: Blob,
    signal?: AbortSignal,
  ) => Promise<FoodLogEntryResponse>;
  removeFoodLogPhoto: (
    id: string,
    signal?: AbortSignal,
  ) => Promise<FoodLogEntryResponse>;
} {
  return {
    async listFoodLog(query = {}, signal) {
      const params = new URLSearchParams();
      if (query.userId !== undefined) {
        params.set('userId', foodLogId(deps.baseUrl, query.userId, 'User'));
      }
      if (query.start !== undefined) {
        params.set('start', calendarDate(deps.baseUrl, query.start, 'start'));
      }
      if (query.end !== undefined) {
        params.set('end', calendarDate(deps.baseUrl, query.end, 'end'));
      }
      const suffix = params.toString();
      const path = suffix === '' ? '/food-log' : `/food-log?${suffix}`;
      return readJson(
        deps,
        path,
        'GET /food-log',
        { method: 'GET', signal },
        parseList,
      );
    },

    async getFoodLogTotals(query, signal) {
      const params = new URLSearchParams({
        date: calendarDate(deps.baseUrl, query.date, 'date'),
      });
      if (query.userId !== undefined) {
        params.set('userId', foodLogId(deps.baseUrl, query.userId, 'User'));
      }
      return readJson(
        deps,
        `/food-log/totals?${params.toString()}`,
        'GET /food-log/totals',
        { method: 'GET', signal },
        parseTotals,
      );
    },

    async getFoodLogEntry(id, signal) {
      const path = `/food-log/${foodLogId(deps.baseUrl, id, 'Food log entry')}`;
      return readJson(
        deps,
        path,
        'GET /food-log/:id',
        { method: 'GET', signal },
        (body, url, status) =>
          parseEntry(body, 'GET /food-log/:id', url, status),
      );
    },

    async createFoodLogEntry(input, signal) {
      return readJson(
        deps,
        '/food-log',
        'POST /food-log',
        {
          method: 'POST',
          body: JSON.stringify(writeBody(deps.baseUrl, input, true)),
          signal,
        },
        (body, url, status) => parseEntry(body, 'POST /food-log', url, status),
      );
    },

    async updateFoodLogEntry(id, input, signal) {
      const path = `/food-log/${foodLogId(deps.baseUrl, id, 'Food log entry')}`;
      return readJson(
        deps,
        path,
        'PATCH /food-log/:id',
        {
          method: 'PATCH',
          body: JSON.stringify(writeBody(deps.baseUrl, input, false)),
          signal,
        },
        (body, url, status) =>
          parseEntry(body, 'PATCH /food-log/:id', url, status),
      );
    },

    async deleteFoodLogEntry(id, signal) {
      const path = `/food-log/${foodLogId(deps.baseUrl, id, 'Food log entry')}`;
      return readEmpty(deps, path, 'DELETE /food-log/:id', {
        method: 'DELETE',
        signal,
      });
    },

    async attachFoodLogPhoto(id, file, signal) {
      const path = `/food-log/${foodLogId(deps.baseUrl, id, 'Food log entry')}/photo`;
      const body = new FormData();
      body.append('file', file, photoFilename(file));
      return readForm(
        deps,
        path,
        'POST /food-log/:id/photo',
        { method: 'POST', body, signal },
        (loaded, url, status) =>
          parseEntry(loaded, 'POST /food-log/:id/photo', url, status),
      );
    },

    async removeFoodLogPhoto(id, signal) {
      const path = `/food-log/${foodLogId(deps.baseUrl, id, 'Food log entry')}/photo`;
      return readJson(
        deps,
        path,
        'DELETE /food-log/:id/photo',
        { method: 'DELETE', signal },
        (body, url, status) =>
          parseEntry(body, 'DELETE /food-log/:id/photo', url, status),
      );
    },
  };
}

function writeBody(
  baseUrl: string,
  input: FoodLogWriteInput | FoodLogUpdateInput,
  creating: boolean,
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (creating || input.eatenAt !== undefined) {
    if (typeof input.eatenAt !== 'string' || input.eatenAt.trim() === '') {
      throw clientError(baseUrl, '/food-log', 'eatenAt is required.');
    }
    body.eatenAt = input.eatenAt.trim();
  }
  if (input.userId !== undefined) {
    body.userId = foodLogId(baseUrl, input.userId, 'User');
  }
  if (input.recipeId !== undefined) {
    body.recipeId =
      input.recipeId === null
        ? null
        : foodLogId(baseUrl, input.recipeId, 'Recipe');
  }
  if (input.foodId !== undefined) {
    body.foodId =
      input.foodId === null ? null : foodLogId(baseUrl, input.foodId, 'Food');
  }
  if (input.title !== undefined) {
    body.title = input.title;
  }
  if (input.servings !== undefined) {
    body.servings = input.servings;
  }
  if (input.quantity !== undefined) {
    body.quantity = input.quantity;
  }
  if (input.unit !== undefined) {
    body.unit = input.unit;
  }
  if (input.note !== undefined) {
    body.note = input.note;
  }
  if (!creating && Object.keys(body).length === 0) {
    throw clientError(
      baseUrl,
      '/food-log',
      'Food log update must include a field to change.',
    );
  }
  return body;
}

function parseList(
  body: unknown,
  url: string,
  status: number,
): FoodLogListResponse {
  const label = 'GET /food-log';
  const record = requireObject(body, label, url, status);
  if (!Array.isArray(record.entries)) {
    throw parseError(
      label,
      url,
      status,
      'returned entries that are not a list.',
    );
  }
  return {
    entries: record.entries.map((entry, index) =>
      parseEntry(entry, `${label} entries[${index}]`, url, status),
    ),
  };
}

function parseTotals(
  body: unknown,
  url: string,
  status: number,
): FoodLogTotalsResponse {
  const label = 'GET /food-log/totals';
  const record = requireObject(body, label, url, status);
  if (!Array.isArray(record.nutrients) || !Array.isArray(record.entries)) {
    throw parseError(label, url, status, 'returned totals that are not lists.');
  }
  if (
    !Array.isArray(record.missingEntryIds) ||
    !Array.isArray(record.partialEntryIds)
  ) {
    throw parseError(
      label,
      url,
      status,
      'returned missing or partial entry ids that are not lists.',
    );
  }
  return {
    date: readDate(record, 'date', label, url, status),
    userId: readId(record, 'userId', label, url, status),
    status: readNutritionStatus(record.status, label, url, status),
    nutrients: record.nutrients.map((nutrient, index) =>
      parseNutrient(nutrient, `${label} nutrients[${index}]`, url, status),
    ),
    entries: record.entries.map((entry, index) =>
      parseTotalsEntry(entry, `${label} entries[${index}]`, url, status),
    ),
    missingEntryIds: record.missingEntryIds.map((id, index) =>
      readListedId(id, `${label} missingEntryIds[${index}]`, url, status),
    ),
    partialEntryIds: record.partialEntryIds.map((id, index) =>
      readListedId(id, `${label} partialEntryIds[${index}]`, url, status),
    ),
  };
}

function parseEntry(
  value: unknown,
  label: string,
  url: string,
  status: number,
): FoodLogEntryResponse {
  const record = requireObject(value, label, url, status);
  return {
    id: readId(record, 'id', label, url, status),
    householdId: readId(record, 'householdId', label, url, status),
    userId: readId(record, 'userId', label, url, status),
    eatenAt: readString(record, 'eatenAt', label, url, status),
    recipeId: readNullableId(record, 'recipeId', label, url, status),
    recipe: parseRecipeSummary(record.recipe, label, url, status),
    foodId: readNullableId(record, 'foodId', label, url, status),
    food: parseFoodSummary(record.food, label, url, status),
    title: readNullableString(record, 'title', label, url, status),
    servings: readNullableString(record, 'servings', label, url, status),
    quantity: readNullableString(record, 'quantity', label, url, status),
    unit: readNullableString(record, 'unit', label, url, status),
    photo: parsePhoto(record.photo, label, url, status),
    note: readNullableString(record, 'note', label, url, status),
    nutrition: parseNutrition(record.nutrition, label, url, status),
    createdAt: readString(record, 'createdAt', label, url, status),
    updatedAt: readString(record, 'updatedAt', label, url, status),
  };
}

function parseRecipeSummary(
  value: unknown,
  label: string,
  url: string,
  status: number,
): FoodLogRecipeSummary | null {
  if (value === null) {
    return null;
  }
  const record = requireObject(value, `${label} recipe`, url, status);
  return {
    id: readId(record, 'id', `${label} recipe`, url, status),
    title: readString(record, 'title', `${label} recipe`, url, status),
    servings: readString(record, 'servings', `${label} recipe`, url, status),
    moduleId: readString(record, 'moduleId', `${label} recipe`, url, status),
  };
}

function parseFoodSummary(
  value: unknown,
  label: string,
  url: string,
  status: number,
): FoodLogFoodSummary | null {
  if (value === null) {
    return null;
  }
  const record = requireObject(value, `${label} food`, url, status);
  return {
    id: readId(record, 'id', `${label} food`, url, status),
    name: readString(record, 'name', `${label} food`, url, status),
  };
}

function parsePhoto(
  value: unknown,
  label: string,
  url: string,
  status: number,
): FoodLogPhoto | null {
  if (value === null) {
    return null;
  }
  const record = requireObject(value, `${label} photo`, url, status);
  const fileStatus = record.status;
  if (typeof fileStatus !== 'string' || !isFileAssetStatus(fileStatus)) {
    throw parseError(
      `${label} photo`,
      url,
      status,
      'returned a status that is not PENDING or READY.',
    );
  }
  if (typeof record.hasThumbnail !== 'boolean') {
    throw parseError(
      `${label} photo`,
      url,
      status,
      'returned hasThumbnail that is not a boolean.',
    );
  }
  return {
    id: readId(record, 'id', `${label} photo`, url, status),
    mimeType: readNullableString(
      record,
      'mimeType',
      `${label} photo`,
      url,
      status,
    ),
    byteSize: readNullableNumber(
      record,
      'byteSize',
      `${label} photo`,
      url,
      status,
    ),
    status: fileStatus,
    hasThumbnail: record.hasThumbnail,
    contentUrl: readString(record, 'contentUrl', `${label} photo`, url, status),
    thumbnailUrl: readNullableString(
      record,
      'thumbnailUrl',
      `${label} photo`,
      url,
      status,
    ),
  };
}

function parseNutrition(
  value: unknown,
  label: string,
  url: string,
  status: number,
): FoodLogNutritionSnapshot {
  const record = requireObject(value, `${label} nutrition`, url, status);
  if (!Array.isArray(record.nutrients) || !Array.isArray(record.issues)) {
    throw parseError(
      `${label} nutrition`,
      url,
      status,
      'returned nutrients or issues that are not lists.',
    );
  }
  return {
    status: readNutritionStatus(
      record.status,
      `${label} nutrition`,
      url,
      status,
    ),
    source: readNutritionSource(
      record.source,
      `${label} nutrition`,
      url,
      status,
    ),
    nutrients: record.nutrients.map((nutrient, index) =>
      parseNutrient(
        nutrient,
        `${label} nutrition nutrients[${index}]`,
        url,
        status,
      ),
    ),
    issues: record.issues.map((issue, index) =>
      parseIssue(issue, `${label} nutrition issues[${index}]`, url, status),
    ),
  };
}

function parseNutrient(
  value: unknown,
  label: string,
  url: string,
  status: number,
): FoodLogNutrientTotal {
  const record = requireObject(value, label, url, status);
  const nutrientStatus = record.status;
  if (nutrientStatus !== 'complete' && nutrientStatus !== 'partial') {
    throw parseError(
      label,
      url,
      status,
      'returned a nutrient status that is not complete or partial.',
    );
  }
  if (typeof record.amount !== 'number' || !Number.isFinite(record.amount)) {
    throw parseError(
      label,
      url,
      status,
      'returned amount that is not a number.',
    );
  }
  return {
    code: readString(record, 'code', label, url, status),
    name: readString(record, 'name', label, url, status),
    unit: readString(record, 'unit', label, url, status),
    amount: record.amount,
    status: nutrientStatus,
    ...readNutrientDisplayMetadata(record),
  };
}

function parseIssue(
  value: unknown,
  label: string,
  url: string,
  status: number,
): FoodLogNutritionIssue {
  const record = requireObject(value, label, url, status);
  return {
    code: readString(record, 'code', label, url, status),
    message: readString(record, 'message', label, url, status),
    ingredientId: readNullableId(record, 'ingredientId', label, url, status),
    foodId: readNullableId(record, 'foodId', label, url, status),
    nutrientCode: readNullableString(
      record,
      'nutrientCode',
      label,
      url,
      status,
    ),
  };
}

function parseTotalsEntry(
  value: unknown,
  label: string,
  url: string,
  status: number,
): FoodLogTotalsEntry {
  const record = requireObject(value, label, url, status);
  if (!Array.isArray(record.issues)) {
    throw parseError(
      label,
      url,
      status,
      'returned issues that are not a list.',
    );
  }
  return {
    id: readId(record, 'id', label, url, status),
    title: readNullableString(record, 'title', label, url, status),
    status: readNutritionStatus(record.status, label, url, status),
    issues: record.issues.map((issue, index) =>
      parseIssue(issue, `${label} issues[${index}]`, url, status),
    ),
  };
}

function readNutritionStatus(
  value: unknown,
  label: string,
  url: string,
  status: number,
): FoodLogNutritionStatus {
  if (
    typeof value !== 'string' ||
    !(FOOD_LOG_NUTRITION_STATUSES as readonly string[]).includes(value)
  ) {
    throw parseError(
      label,
      url,
      status,
      'returned a nutrition status that is not complete, partial, or missing.',
    );
  }
  return value as FoodLogNutritionStatus;
}

function readNutritionSource(
  value: unknown,
  label: string,
  url: string,
  status: number,
): FoodLogNutritionSource {
  if (
    typeof value !== 'string' ||
    !(FOOD_LOG_NUTRITION_SOURCES as readonly string[]).includes(value)
  ) {
    throw parseError(
      label,
      url,
      status,
      'returned a nutrition source that is not recipe, food, or free-text.',
    );
  }
  return value as FoodLogNutritionSource;
}

function foodLogId(baseUrl: string, id: string, label: string): string {
  if (!ID.test(id)) {
    throw clientError(
      baseUrl,
      '/food-log',
      `${label} id "${id}" must be a UUID.`,
    );
  }
  return id;
}

function calendarDate(baseUrl: string, value: string, label: string): string {
  const match = DATE.exec(value);
  if (match === null) {
    throw clientError(baseUrl, '/food-log', `${label} must be YYYY-MM-DD.`);
  }
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  if (date.toISOString().slice(0, 10) !== value) {
    throw clientError(baseUrl, '/food-log', `${label} must be YYYY-MM-DD.`);
  }
  return value;
}

function photoFilename(file: Blob): string {
  if (
    'name' in file &&
    typeof file.name === 'string' &&
    file.name.trim() !== ''
  ) {
    return file.name;
  }
  return 'food-log-photo';
}

function requireObject(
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

function readNullableNumber(
  record: Record<string, unknown>,
  key: string,
  label: string,
  url: string,
  status: number,
): number | null {
  const value = record[key];
  if (value === null) {
    return null;
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw parseError(
      label,
      url,
      status,
      `returned ${key} that is not a number or null.`,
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

function readListedId(
  value: unknown,
  label: string,
  url: string,
  status: number,
): string {
  if (typeof value !== 'string' || !ID.test(value)) {
    throw parseError(label, url, status, 'returned an id that is not a UUID.');
  }
  return value;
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
    throw parseError(label, url, status, `returned ${key} that is not a date.`);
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

async function readJson<T>(
  deps: FoodLogClientDeps,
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

async function readForm<T>(
  deps: FoodLogClientDeps,
  path: string,
  label: string,
  init: { method: string; body: FormData; signal?: AbortSignal },
  parse: (body: unknown, url: string, status: number) => T,
): Promise<T> {
  const url = `${deps.baseUrl}${path}`;
  const response = await request(deps, url, {
    method: init.method,
    headers: { Accept: 'application/json' },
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
  deps: FoodLogClientDeps,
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
  deps: FoodLogClientDeps,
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
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'message' in parsed &&
      typeof parsed.message === 'string' &&
      parsed.message.trim() !== ''
    ) {
      return `: ${parsed.message.trim().replace(CONNECTION_URL, (_match, scheme: string) => `${scheme.toLowerCase()}://***`)}`;
    }
  } catch {
    // The body is not JSON. Fall through to clipped text.
  }
  return `: ${trimmed.slice(0, 200)}`;
}
