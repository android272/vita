import {
  isShoppingItemGroupBy,
  isShoppingItemSource,
  isShoppingVisibility,
  type ShoppingClearCheckedResponse,
  type ShoppingItemGroupBy,
  type ShoppingItemGroupResponse,
  type ShoppingItemListResponse,
  type ShoppingItemResponse,
  type ShoppingListCollectionResponse,
  type ShoppingListResponse,
  type ShoppingVisibility,
} from '@vita/types';
import { isUnitId } from '@vita/units';
import { ApiClientError, isAbortError } from './api-error.js';

type FetchImpl = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface ShoppingClientDeps {
  baseUrl: string;
  fetchImpl: FetchImpl;
}

export interface ShoppingListCreateInput {
  name: string;
}

export interface ShoppingListUpdateInput {
  name: string;
}

export interface ShoppingItemListQuery {
  store?: string;
  groupBy?: ShoppingItemGroupBy;
}

export interface ShoppingItemCreateInput {
  name: string;
  foodId?: string | null;
  quantity?: string | null;
  unit?: string | null;
  store?: string | null;
  category?: string | null;
  visibility?: ShoppingVisibility;
  visibleUserIds?: readonly string[];
}

export interface ShoppingItemUpdateInput {
  name?: string;
  foodId?: string | null;
  quantity?: string | null;
  unit?: string | null;
  store?: string | null;
  category?: string | null;
  visibility?: ShoppingVisibility;
  visibleUserIds?: readonly string[];
}

/**
 * Optional check-off fields for pantry restock.
 * `restockRequested` false skips sending that item to the pantry.
 * `locationId` chooses the restock location when restock stays on.
 */
export interface ShoppingItemCheckInput {
  restockRequested?: boolean;
  locationId?: string | null;
}

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DECIMAL = /^\d{1,10}(\.\d{1,6})?$/;
const CONNECTION_URL = /(postgres(?:ql)?|redis):\/\/\S+/gi;
const LIST_NAME_MAX = 80;
const ITEM_NAME_MAX = 200;
const LABEL_MAX = 80;

export function createShoppingClient(deps: ShoppingClientDeps): {
  listShoppingLists: (
    signal?: AbortSignal,
  ) => Promise<ShoppingListCollectionResponse>;
  createShoppingList: (
    input: ShoppingListCreateInput,
    signal?: AbortSignal,
  ) => Promise<ShoppingListResponse>;
  getShoppingList: (
    id: string,
    signal?: AbortSignal,
  ) => Promise<ShoppingListResponse>;
  updateShoppingList: (
    id: string,
    input: ShoppingListUpdateInput,
    signal?: AbortSignal,
  ) => Promise<ShoppingListResponse>;
  deleteShoppingList: (id: string, signal?: AbortSignal) => Promise<void>;
  listShoppingItems: (
    listId: string,
    query?: ShoppingItemListQuery,
    signal?: AbortSignal,
  ) => Promise<ShoppingItemListResponse>;
  addShoppingItem: (
    listId: string,
    input: ShoppingItemCreateInput,
    signal?: AbortSignal,
  ) => Promise<ShoppingItemResponse>;
  clearCheckedShoppingItems: (
    listId: string,
    signal?: AbortSignal,
  ) => Promise<ShoppingClearCheckedResponse>;
  getShoppingItem: (
    id: string,
    signal?: AbortSignal,
  ) => Promise<ShoppingItemResponse>;
  updateShoppingItem: (
    id: string,
    input: ShoppingItemUpdateInput,
    signal?: AbortSignal,
  ) => Promise<ShoppingItemResponse>;
  checkShoppingItem: (
    id: string,
    input?: ShoppingItemCheckInput,
    signal?: AbortSignal,
  ) => Promise<ShoppingItemResponse>;
  uncheckShoppingItem: (
    id: string,
    signal?: AbortSignal,
  ) => Promise<ShoppingItemResponse>;
  deleteShoppingItem: (id: string, signal?: AbortSignal) => Promise<void>;
} {
  return {
    async listShoppingLists(signal) {
      return readJson(
        deps,
        '/shopping/lists',
        'GET /shopping/lists',
        { method: 'GET', signal },
        parseListCollection,
      );
    },

    async createShoppingList(input, signal) {
      return readJson(
        deps,
        '/shopping/lists',
        'POST /shopping/lists',
        {
          method: 'POST',
          body: JSON.stringify({
            name: requiredName(deps.baseUrl, input.name, 'Name', LIST_NAME_MAX),
          }),
          signal,
        },
        (body, url, status) =>
          parseList(body, 'POST /shopping/lists', url, status),
      );
    },

    async getShoppingList(id, signal) {
      const path = `/shopping/lists/${shoppingId(deps.baseUrl, id, 'List')}`;
      return readJson(
        deps,
        path,
        'GET /shopping/lists/:id',
        { method: 'GET', signal },
        (body, url, status) =>
          parseList(body, 'GET /shopping/lists/:id', url, status),
      );
    },

    async updateShoppingList(id, input, signal) {
      const path = `/shopping/lists/${shoppingId(deps.baseUrl, id, 'List')}`;
      return readJson(
        deps,
        path,
        'PATCH /shopping/lists/:id',
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: requiredName(deps.baseUrl, input.name, 'Name', LIST_NAME_MAX),
          }),
          signal,
        },
        (body, url, status) =>
          parseList(body, 'PATCH /shopping/lists/:id', url, status),
      );
    },

    async deleteShoppingList(id, signal) {
      const path = `/shopping/lists/${shoppingId(deps.baseUrl, id, 'List')}`;
      await readEmpty(deps, path, 'DELETE /shopping/lists/:id', {
        method: 'DELETE',
        signal,
      });
    },

    async listShoppingItems(listId, query, signal) {
      const path = itemListPath(deps.baseUrl, listId, query);
      return readJson(
        deps,
        path,
        'GET /shopping/lists/:id/items',
        { method: 'GET', signal },
        parseItemList,
      );
    },

    async addShoppingItem(listId, input, signal) {
      const path = `/shopping/lists/${shoppingId(deps.baseUrl, listId, 'List')}/items`;
      return readJson(
        deps,
        path,
        'POST /shopping/lists/:id/items',
        {
          method: 'POST',
          body: JSON.stringify(itemCreateBody(deps.baseUrl, input)),
          signal,
        },
        (body, url, status) =>
          parseShoppingItem(
            body,
            'POST /shopping/lists/:id/items',
            url,
            status,
          ),
      );
    },

    async clearCheckedShoppingItems(listId, signal) {
      const path = `/shopping/lists/${shoppingId(deps.baseUrl, listId, 'List')}/clear-checked`;
      return readJson(
        deps,
        path,
        'POST /shopping/lists/:id/clear-checked',
        { method: 'POST', signal },
        parseClearChecked,
      );
    },

    async getShoppingItem(id, signal) {
      const path = `/shopping/items/${shoppingId(deps.baseUrl, id, 'Item')}`;
      return readJson(
        deps,
        path,
        'GET /shopping/items/:id',
        { method: 'GET', signal },
        (body, url, status) =>
          parseShoppingItem(body, 'GET /shopping/items/:id', url, status),
      );
    },

    async updateShoppingItem(id, input, signal) {
      const path = `/shopping/items/${shoppingId(deps.baseUrl, id, 'Item')}`;
      return readJson(
        deps,
        path,
        'PATCH /shopping/items/:id',
        {
          method: 'PATCH',
          body: JSON.stringify(itemUpdateBody(deps.baseUrl, input)),
          signal,
        },
        (body, url, status) =>
          parseShoppingItem(body, 'PATCH /shopping/items/:id', url, status),
      );
    },

    async checkShoppingItem(id, input, signal) {
      const path = `/shopping/items/${shoppingId(deps.baseUrl, id, 'Item')}/check`;
      const body = checkBody(deps.baseUrl, input);
      return readJson(
        deps,
        path,
        'POST /shopping/items/:id/check',
        {
          method: 'POST',
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          signal,
        },
        (bodyValue, url, status) =>
          parseShoppingItem(
            bodyValue,
            'POST /shopping/items/:id/check',
            url,
            status,
          ),
      );
    },

    async uncheckShoppingItem(id, signal) {
      const path = `/shopping/items/${shoppingId(deps.baseUrl, id, 'Item')}/uncheck`;
      return readJson(
        deps,
        path,
        'POST /shopping/items/:id/uncheck',
        { method: 'POST', signal },
        (body, url, status) =>
          parseShoppingItem(
            body,
            'POST /shopping/items/:id/uncheck',
            url,
            status,
          ),
      );
    },

    async deleteShoppingItem(id, signal) {
      const path = `/shopping/items/${shoppingId(deps.baseUrl, id, 'Item')}`;
      await readEmpty(deps, path, 'DELETE /shopping/items/:id', {
        method: 'DELETE',
        signal,
      });
    },
  };
}

export function parseShoppingItem(
  value: unknown,
  label: string,
  url: string,
  status: number,
): ShoppingItemResponse {
  const record = objectBody(value, label, url, status);
  const source = readString(record, 'source', label, url, status);
  if (!isShoppingItemSource(source)) {
    throw parseError(
      label,
      url,
      status,
      'returned a source that is not MANUAL or MEAL_PLAN.',
    );
  }
  const visibility = readString(record, 'visibility', label, url, status);
  if (!isShoppingVisibility(visibility)) {
    throw parseError(
      label,
      url,
      status,
      'returned a visibility that is not HOUSEHOLD, PRIVATE, or SELECTED_USERS.',
    );
  }
  if (typeof record.checked !== 'boolean') {
    throw parseError(
      label,
      url,
      status,
      'returned checked that is not true or false.',
    );
  }
  if (!Array.isArray(record.visibleUserIds)) {
    throw parseError(
      label,
      url,
      status,
      'returned visibleUserIds that is not a list.',
    );
  }
  return {
    id: readString(record, 'id', label, url, status),
    householdId: readString(record, 'householdId', label, url, status),
    listId: readString(record, 'listId', label, url, status),
    foodId: readNullableString(record, 'foodId', label, url, status),
    name: readString(record, 'name', label, url, status),
    nameKey: readString(record, 'nameKey', label, url, status),
    quantity: readNullableString(record, 'quantity', label, url, status),
    unit: readNullableString(record, 'unit', label, url, status),
    checked: record.checked,
    checkedBy: readNullableString(record, 'checkedBy', label, url, status),
    checkedAt: readNullableString(record, 'checkedAt', label, url, status),
    source,
    sourceModule: readString(record, 'sourceModule', label, url, status),
    store: readNullableString(record, 'store', label, url, status),
    category: readNullableString(record, 'category', label, url, status),
    visibility,
    visibleUserIds: record.visibleUserIds.map((entry, index) => {
      if (typeof entry !== 'string') {
        throw parseError(
          label,
          url,
          status,
          `returned visibleUserIds[${index}] that is not text.`,
        );
      }
      return entry;
    }),
    createdBy: readString(record, 'createdBy', label, url, status),
    createdAt: readString(record, 'createdAt', label, url, status),
    updatedAt: readString(record, 'updatedAt', label, url, status),
  };
}

function itemListPath(
  baseUrl: string,
  listId: string,
  query: ShoppingItemListQuery = {},
): string {
  const params = new URLSearchParams();
  if (query.store !== undefined) {
    params.set('store', requiredName(baseUrl, query.store, 'Store', LABEL_MAX));
  }
  if (query.groupBy !== undefined) {
    if (!isShoppingItemGroupBy(query.groupBy)) {
      throw clientError(
        baseUrl,
        '/shopping/lists',
        'groupBy must be store or category.',
      );
    }
    params.set('groupBy', query.groupBy);
  }
  const path = `/shopping/lists/${shoppingId(baseUrl, listId, 'List')}/items`;
  const text = params.toString();
  return text === '' ? path : `${path}?${text}`;
}

function itemCreateBody(
  baseUrl: string,
  input: ShoppingItemCreateInput,
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    name: requiredName(baseUrl, input.name, 'Name', ITEM_NAME_MAX),
  };
  assignItemOptionals(baseUrl, body, input);
  return body;
}

function itemUpdateBody(
  baseUrl: string,
  input: ShoppingItemUpdateInput,
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (input.name !== undefined) {
    body.name = requiredName(baseUrl, input.name, 'Name', ITEM_NAME_MAX);
  }
  assignItemOptionals(baseUrl, body, input);
  if (Object.keys(body).length === 0) {
    throw clientError(
      baseUrl,
      '/shopping/items',
      'Shopping item update must include a field to change.',
    );
  }
  return body;
}

function assignItemOptionals(
  baseUrl: string,
  body: Record<string, unknown>,
  input: ShoppingItemCreateInput | ShoppingItemUpdateInput,
): void {
  if (input.foodId !== undefined) {
    body.foodId =
      input.foodId === null ? null : shoppingId(baseUrl, input.foodId, 'Food');
  }
  if (input.quantity !== undefined) {
    body.quantity =
      input.quantity === null
        ? null
        : positiveDecimal(baseUrl, input.quantity, 'Quantity');
  }
  if (input.unit !== undefined) {
    body.unit = input.unit === null ? null : unitId(baseUrl, input.unit);
  }
  if (input.store !== undefined) {
    body.store =
      input.store === null
        ? null
        : requiredName(baseUrl, input.store, 'Store', LABEL_MAX);
  }
  if (input.category !== undefined) {
    body.category =
      input.category === null
        ? null
        : requiredName(baseUrl, input.category, 'Category', LABEL_MAX);
  }
  if (input.visibility !== undefined) {
    if (!isShoppingVisibility(input.visibility)) {
      throw clientError(
        baseUrl,
        '/shopping/items',
        'visibility must be HOUSEHOLD, PRIVATE, or SELECTED_USERS.',
      );
    }
    body.visibility = input.visibility;
  }
  if (input.visibleUserIds !== undefined) {
    body.visibleUserIds = input.visibleUserIds.map((id) =>
      shoppingId(baseUrl, id, 'Member'),
    );
  }
}

function checkBody(
  baseUrl: string,
  input: ShoppingItemCheckInput | undefined,
): Record<string, unknown> | undefined {
  if (input === undefined) {
    return undefined;
  }
  const body: Record<string, unknown> = {};
  if (input.restockRequested !== undefined) {
    body.restockRequested = input.restockRequested;
  }
  if (input.locationId !== undefined) {
    body.locationId =
      input.locationId === null
        ? null
        : shoppingId(baseUrl, input.locationId, 'Location');
  }
  return Object.keys(body).length === 0 ? undefined : body;
}

function parseListCollection(
  body: unknown,
  url: string,
  status: number,
): ShoppingListCollectionResponse {
  const label = 'GET /shopping/lists';
  const record = objectBody(body, label, url, status);
  if (!Array.isArray(record.lists)) {
    throw parseError(label, url, status, 'returned lists that are not a list.');
  }
  return {
    lists: record.lists.map((entry) => parseList(entry, label, url, status)),
  };
}

function parseList(
  value: unknown,
  label: string,
  url: string,
  status: number,
): ShoppingListResponse {
  const record = objectBody(value, label, url, status);
  return {
    id: readString(record, 'id', label, url, status),
    householdId: readString(record, 'householdId', label, url, status),
    name: readString(record, 'name', label, url, status),
    createdById: readNullableString(record, 'createdById', label, url, status),
    createdAt: readString(record, 'createdAt', label, url, status),
    updatedAt: readString(record, 'updatedAt', label, url, status),
  };
}

function parseItemList(
  body: unknown,
  url: string,
  status: number,
): ShoppingItemListResponse {
  const label = 'GET /shopping/lists/:id/items';
  const record = objectBody(body, label, url, status);
  if (!Array.isArray(record.items)) {
    throw parseError(label, url, status, 'returned items that are not a list.');
  }
  const items = record.items.map((entry) =>
    parseShoppingItem(entry, label, url, status),
  );
  if (record.groups === undefined) {
    return { items };
  }
  if (!Array.isArray(record.groups)) {
    throw parseError(
      label,
      url,
      status,
      'returned groups that are not a list.',
    );
  }
  return {
    items,
    groups: record.groups.map((entry) => parseGroup(entry, label, url, status)),
  };
}

function parseGroup(
  value: unknown,
  label: string,
  url: string,
  status: number,
): ShoppingItemGroupResponse {
  const record = objectBody(value, label, url, status);
  if (record.key !== null && typeof record.key !== 'string') {
    throw parseError(
      label,
      url,
      status,
      'returned a group key that is not text or null.',
    );
  }
  if (!Array.isArray(record.items)) {
    throw parseError(label, url, status, 'returned a group without items.');
  }
  return {
    key: record.key,
    items: record.items.map((entry) =>
      parseShoppingItem(entry, label, url, status),
    ),
  };
}

function parseClearChecked(
  body: unknown,
  url: string,
  status: number,
): ShoppingClearCheckedResponse {
  const label = 'POST /shopping/lists/:id/clear-checked';
  const record = objectBody(body, label, url, status);
  if (!Array.isArray(record.clearedIds)) {
    throw parseError(
      label,
      url,
      status,
      'returned clearedIds that is not a list.',
    );
  }
  return {
    clearedIds: record.clearedIds.map((entry, index) => {
      if (typeof entry !== 'string') {
        throw parseError(
          label,
          url,
          status,
          `returned clearedIds[${index}] that is not text.`,
        );
      }
      return entry;
    }),
  };
}

function shoppingId(baseUrl: string, id: string, label: string): string {
  if (!ID.test(id)) {
    throw clientError(
      baseUrl,
      '/shopping',
      `${label} id "${id}" must be a UUID.`,
    );
  }
  return id;
}

function requiredName(
  baseUrl: string,
  value: string,
  label: string,
  max: number,
): string {
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed === '') {
    throw clientError(baseUrl, '/shopping', `${label} is required.`);
  }
  if (trimmed.length > max) {
    throw clientError(
      baseUrl,
      '/shopping',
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
      '/shopping',
      `${label} must be a positive number with up to 6 decimal places.`,
    );
  }
  return trimmed;
}

function unitId(baseUrl: string, value: string): string {
  if (!isUnitId(value)) {
    throw clientError(
      baseUrl,
      '/shopping',
      `Unit "${value}" is not a Vita unit.`,
    );
  }
  return value;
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
  deps: ShoppingClientDeps,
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
  deps: ShoppingClientDeps,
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
  deps: ShoppingClientDeps,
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
