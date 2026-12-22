import {
  PANTRY_DOMAINS,
  isPantryDomain,
  type PantryConsumeResponse,
  type PantryDomain,
  type PantryDrawResponse,
  type PantryItemListResponse,
  type PantryItemResponse,
  type PantryLocationListResponse,
  type PantryLocationResponse,
  type PantryLocationTreeNode,
  type PantryRollupLocationResponse,
  type PantryRollupResponse,
} from '@vita/types';
import { isUnitId, type UnitId } from '@vita/units';
import { ApiClientError, isAbortError } from './api-error.js';

type FetchImpl = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface PantryClientDeps {
  baseUrl: string;
  fetchImpl: FetchImpl;
}

export interface PantryItemListQuery {
  category?: string;
  locationId?: string;
  expiringWithinDays?: number;
  lowStock?: boolean;
}

export interface PantryItemCreateInput {
  locationId: string;
  name: string;
  quantity: string;
  unit: string;
  foodId?: string | null;
  expiresAt?: string | null;
  lowStockThreshold?: string | null;
  categories?: readonly string[];
}

export interface PantryItemUpdateInput {
  locationId?: string;
  name?: string;
  quantity?: string;
  unit?: string;
  foodId?: string | null;
  expiresAt?: string | null;
  lowStockThreshold?: string | null;
  categories?: readonly string[];
}

export interface PantryConsumeInput {
  quantity: string;
  unit: string;
}

export interface PantryHouseholdConsumeInput extends PantryConsumeInput {
  foodId?: string | null;
  name?: string | null;
}

export interface PantryLocationCreateInput {
  name: string;
  sortOrder?: number;
  parentId?: string | null;
}

export interface PantryLocationUpdateInput {
  name?: string;
  sortOrder?: number;
  parentId?: string | null;
}

export interface PantryLocationDeleteInput {
  moveToLocationId?: string | null;
}

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DECIMAL = /^\d{1,10}(\.\d{1,6})?$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const CONNECTION_URL = /(postgres(?:ql)?|redis):\/\/\S+/gi;
const CATEGORY_PARTS = new Set([
  'food',
  'edible',
  'apothecary',
  'cleaning',
  'brewing',
  'supplement',
  'supplements',
]);

export function createPantryClient(deps: PantryClientDeps): {
  listPantryLocations: (
    signal?: AbortSignal,
  ) => Promise<PantryLocationListResponse>;
  createPantryLocation: (
    input: PantryLocationCreateInput,
    signal?: AbortSignal,
  ) => Promise<PantryLocationResponse>;
  updatePantryLocation: (
    id: string,
    input: PantryLocationUpdateInput,
    signal?: AbortSignal,
  ) => Promise<PantryLocationResponse>;
  deletePantryLocation: (
    id: string,
    input?: PantryLocationDeleteInput,
    signal?: AbortSignal,
  ) => Promise<void>;
  listPantryItems: (
    query?: PantryItemListQuery,
    signal?: AbortSignal,
  ) => Promise<PantryItemListResponse>;
  createPantryItem: (
    input: PantryItemCreateInput,
    signal?: AbortSignal,
  ) => Promise<PantryItemResponse>;
  updatePantryItem: (
    id: string,
    input: PantryItemUpdateInput,
    signal?: AbortSignal,
  ) => Promise<PantryItemResponse>;
  deletePantryItem: (id: string, signal?: AbortSignal) => Promise<void>;
  consumePantryItem: (
    id: string,
    input: PantryConsumeInput,
    signal?: AbortSignal,
  ) => Promise<PantryConsumeResponse>;
  consumePantry: (
    input: PantryHouseholdConsumeInput,
    signal?: AbortSignal,
  ) => Promise<PantryConsumeResponse>;
} {
  return {
    async listPantryLocations(signal?: AbortSignal) {
      return readJson(
        deps,
        '/pantry/locations',
        'GET /pantry/locations',
        { method: 'GET', signal },
        parseLocationList,
      );
    },

    async createPantryLocation(input, signal) {
      return readJson(
        deps,
        '/pantry/locations',
        'POST /pantry/locations',
        {
          method: 'POST',
          body: JSON.stringify(locationCreateBody(deps.baseUrl, input)),
          signal,
        },
        (body, url, status) =>
          parseLocation(body, 'POST /pantry/locations', url, status),
      );
    },

    async updatePantryLocation(id, input, signal) {
      const path = `/pantry/locations/${pantryId(deps.baseUrl, id, 'Location')}`;
      return readJson(
        deps,
        path,
        'PATCH /pantry/locations/:id',
        {
          method: 'PATCH',
          body: JSON.stringify(locationUpdateBody(deps.baseUrl, input)),
          signal,
        },
        (body, url, status) =>
          parseLocation(body, 'PATCH /pantry/locations/:id', url, status),
      );
    },

    async deletePantryLocation(id, input, signal) {
      const path = `/pantry/locations/${pantryId(deps.baseUrl, id, 'Location')}`;
      const move = input?.moveToLocationId ?? null;
      return readEmpty(deps, path, 'DELETE /pantry/locations/:id', {
        method: 'DELETE',
        body:
          move === null
            ? undefined
            : JSON.stringify({
                moveToLocationId: pantryId(deps.baseUrl, move, 'Move target'),
              }),
        json: move !== null,
        signal,
      });
    },

    async listPantryItems(query, signal) {
      return readJson(
        deps,
        itemQueryPath(deps.baseUrl, query),
        'GET /pantry/items',
        { method: 'GET', signal },
        parseItemList,
      );
    },

    async createPantryItem(input, signal) {
      return readJson(
        deps,
        '/pantry/items',
        'POST /pantry/items',
        {
          method: 'POST',
          body: JSON.stringify(itemCreateBody(deps.baseUrl, input)),
          signal,
        },
        (body, url, status) =>
          parseItem(body, 'POST /pantry/items', url, status),
      );
    },

    async updatePantryItem(id, input, signal) {
      const path = `/pantry/items/${pantryId(deps.baseUrl, id, 'Item')}`;
      return readJson(
        deps,
        path,
        'PATCH /pantry/items/:id',
        {
          method: 'PATCH',
          body: JSON.stringify(itemUpdateBody(deps.baseUrl, input)),
          signal,
        },
        (body, url, status) =>
          parseItem(body, 'PATCH /pantry/items/:id', url, status),
      );
    },

    async deletePantryItem(id, signal) {
      const path = `/pantry/items/${pantryId(deps.baseUrl, id, 'Item')}`;
      await readEmpty(deps, path, 'DELETE /pantry/items/:id', {
        method: 'DELETE',
        signal,
      });
    },

    async consumePantryItem(id, input, signal) {
      const path = `/pantry/items/${pantryId(deps.baseUrl, id, 'Item')}/consume`;
      return readJson(
        deps,
        path,
        'POST /pantry/items/:id/consume',
        {
          method: 'POST',
          body: JSON.stringify(consumeBody(deps.baseUrl, input)),
          signal,
        },
        (body, url, status) =>
          parseConsume(body, 'POST /pantry/items/:id/consume', url, status),
      );
    },

    async consumePantry(input, signal) {
      return readJson(
        deps,
        '/pantry/consume',
        'POST /pantry/consume',
        {
          method: 'POST',
          body: JSON.stringify(householdConsumeBody(deps.baseUrl, input)),
          signal,
        },
        (body, url, status) =>
          parseConsume(body, 'POST /pantry/consume', url, status),
      );
    },
  };
}

function itemQueryPath(
  baseUrl: string,
  query: PantryItemListQuery = {},
): string {
  const params = new URLSearchParams();
  if (query.category !== undefined) {
    params.set('category', categoryQuery(baseUrl, query.category));
  }
  if (query.locationId !== undefined) {
    params.set('locationId', pantryId(baseUrl, query.locationId, 'Location'));
  }
  if (query.expiringWithinDays !== undefined) {
    params.set(
      'expiringWithinDays',
      String(expiringDays(baseUrl, query.expiringWithinDays)),
    );
  }
  if (query.lowStock !== undefined) {
    params.set('lowStock', query.lowStock ? 'true' : 'false');
  }
  const text = params.toString();
  return text === '' ? '/pantry/items' : `/pantry/items?${text}`;
}

function locationCreateBody(
  baseUrl: string,
  input: PantryLocationCreateInput,
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    name: requiredName(baseUrl, input.name, 'Name', 80),
  };
  if (input.sortOrder !== undefined) {
    body.sortOrder = sortOrder(baseUrl, input.sortOrder);
  }
  if (input.parentId !== undefined) {
    body.parentId =
      input.parentId === null
        ? null
        : pantryId(baseUrl, input.parentId, 'Parent');
  }
  return body;
}

function locationUpdateBody(
  baseUrl: string,
  input: PantryLocationUpdateInput,
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (input.name !== undefined) {
    body.name = requiredName(baseUrl, input.name, 'Name', 80);
  }
  if (input.sortOrder !== undefined) {
    body.sortOrder = sortOrder(baseUrl, input.sortOrder);
  }
  if (input.parentId !== undefined) {
    body.parentId =
      input.parentId === null
        ? null
        : pantryId(baseUrl, input.parentId, 'Parent');
  }
  if (Object.keys(body).length === 0) {
    throw clientError(
      baseUrl,
      '/pantry/locations',
      'Pantry location update must include a field to change.',
    );
  }
  return body;
}

function itemCreateBody(
  baseUrl: string,
  input: PantryItemCreateInput,
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    locationId: pantryId(baseUrl, input.locationId, 'Location'),
    name: requiredName(baseUrl, input.name, 'Name', 200),
    quantity: positiveDecimal(baseUrl, input.quantity, 'Quantity'),
    unit: unitId(baseUrl, input.unit),
  };
  assignItemOptionals(baseUrl, body, input);
  return body;
}

function itemUpdateBody(
  baseUrl: string,
  input: PantryItemUpdateInput,
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (input.locationId !== undefined) {
    body.locationId = pantryId(baseUrl, input.locationId, 'Location');
  }
  if (input.name !== undefined) {
    body.name = requiredName(baseUrl, input.name, 'Name', 200);
  }
  if (input.quantity !== undefined) {
    body.quantity = positiveDecimal(baseUrl, input.quantity, 'Quantity');
  }
  if (input.unit !== undefined) {
    body.unit = unitId(baseUrl, input.unit);
  }
  assignItemOptionals(baseUrl, body, input);
  if (Object.keys(body).length === 0) {
    throw clientError(
      baseUrl,
      '/pantry/items',
      'Pantry item update must include a field to change.',
    );
  }
  return body;
}

function assignItemOptionals(
  baseUrl: string,
  body: Record<string, unknown>,
  input: PantryItemCreateInput | PantryItemUpdateInput,
): void {
  if (input.foodId !== undefined) {
    body.foodId =
      input.foodId === null ? null : pantryId(baseUrl, input.foodId, 'Food');
  }
  if (input.expiresAt !== undefined) {
    body.expiresAt =
      input.expiresAt === null ? null : isoDate(baseUrl, input.expiresAt);
  }
  if (input.lowStockThreshold !== undefined) {
    body.lowStockThreshold =
      input.lowStockThreshold === null
        ? null
        : nonNegativeDecimal(
            baseUrl,
            input.lowStockThreshold,
            'Low-stock threshold',
          );
  }
  if (input.categories !== undefined) {
    body.categories = categories(baseUrl, input.categories);
  }
}

function consumeBody(
  baseUrl: string,
  input: PantryConsumeInput,
): Record<string, unknown> {
  return {
    quantity: positiveDecimal(baseUrl, input.quantity, 'Quantity'),
    unit: unitId(baseUrl, input.unit),
  };
}

function householdConsumeBody(
  baseUrl: string,
  input: PantryHouseholdConsumeInput,
): Record<string, unknown> {
  const foodId =
    input.foodId === undefined || input.foodId === null
      ? null
      : pantryId(baseUrl, input.foodId, 'Food');
  const name =
    input.name === undefined || input.name === null
      ? null
      : requiredName(baseUrl, input.name, 'Name', 200);
  if ((foodId === null) === (name === null)) {
    throw clientError(
      baseUrl,
      '/pantry/consume',
      'Consume must include either foodId or name.',
    );
  }
  return {
    ...consumeBody(baseUrl, input),
    ...(foodId === null ? { name } : { foodId }),
  };
}

function parseLocationList(
  body: unknown,
  url: string,
  status: number,
): PantryLocationListResponse {
  const label = 'GET /pantry/locations';
  const record = objectBody(body, label, url, status);
  if (!Array.isArray(record.locations) || !Array.isArray(record.tree)) {
    throw parseError(
      label,
      url,
      status,
      'returned locations that are not a list.',
    );
  }
  return {
    locations: record.locations.map((entry) =>
      parseLocation(entry, label, url, status),
    ),
    tree: record.tree.map((entry) =>
      parseLocationNode(entry, label, url, status),
    ),
  };
}

function parseItemList(
  body: unknown,
  url: string,
  status: number,
): PantryItemListResponse {
  const label = 'GET /pantry/items';
  const record = objectBody(body, label, url, status);
  if (!Array.isArray(record.items) || !Array.isArray(record.rollups)) {
    throw parseError(label, url, status, 'returned items that are not a list.');
  }
  return {
    items: record.items.map((entry) => parseItem(entry, label, url, status)),
    rollups: record.rollups.map((entry) =>
      parseRollup(entry, label, url, status),
    ),
  };
}

function parseLocationNode(
  value: unknown,
  label: string,
  url: string,
  status: number,
): PantryLocationTreeNode {
  const record = objectBody(value, label, url, status);
  if (!Array.isArray(record.children)) {
    throw parseError(
      label,
      url,
      status,
      'returned a location without children.',
    );
  }
  return {
    ...parseLocation(record, label, url, status),
    children: record.children.map((child) =>
      parseLocationNode(child, label, url, status),
    ),
  };
}

function parseLocation(
  value: unknown,
  label: string,
  url: string,
  status: number,
): PantryLocationResponse {
  const record = objectBody(value, label, url, status);
  const sort = record.sortOrder;
  if (typeof sort !== 'number' || !Number.isInteger(sort)) {
    throw parseError(
      label,
      url,
      status,
      'returned a location sort order that is not a whole number.',
    );
  }
  return {
    id: readString(record, 'id', label, url, status),
    householdId: readString(record, 'householdId', label, url, status),
    name: readString(record, 'name', label, url, status),
    sortOrder: sort,
    parentId: readNullableString(record, 'parentId', label, url, status),
    createdById: readNullableString(record, 'createdById', label, url, status),
    createdAt: readString(record, 'createdAt', label, url, status),
    updatedAt: readString(record, 'updatedAt', label, url, status),
  };
}

function parseItem(
  value: unknown,
  label: string,
  url: string,
  status: number,
): PantryItemResponse {
  const record = objectBody(value, label, url, status);
  return {
    id: readString(record, 'id', label, url, status),
    householdId: readString(record, 'householdId', label, url, status),
    locationId: readString(record, 'locationId', label, url, status),
    locationName: readString(record, 'locationName', label, url, status),
    foodId: readNullableString(record, 'foodId', label, url, status),
    name: readString(record, 'name', label, url, status),
    nameKey: readString(record, 'nameKey', label, url, status),
    groupKey: readString(record, 'groupKey', label, url, status),
    quantity: readString(record, 'quantity', label, url, status),
    unit: readString(record, 'unit', label, url, status),
    expiresAt: readNullableString(record, 'expiresAt', label, url, status),
    lowStockThreshold: readNullableString(
      record,
      'lowStockThreshold',
      label,
      url,
      status,
    ),
    categories: readDomains(record.categories, label, url, status),
    createdById: readNullableString(record, 'createdById', label, url, status),
    createdAt: readString(record, 'createdAt', label, url, status),
    updatedAt: readString(record, 'updatedAt', label, url, status),
  };
}

function parseRollup(
  value: unknown,
  label: string,
  url: string,
  status: number,
): PantryRollupResponse {
  const record = objectBody(value, label, url, status);
  if (typeof record.compatible !== 'boolean') {
    throw parseError(
      label,
      url,
      status,
      'returned a roll-up without compatible.',
    );
  }
  if (!Array.isArray(record.locations)) {
    throw parseError(
      label,
      url,
      status,
      'returned a roll-up without locations.',
    );
  }
  return {
    groupKey: readString(record, 'groupKey', label, url, status),
    foodId: readNullableString(record, 'foodId', label, url, status),
    name: readString(record, 'name', label, url, status),
    nameKey: readString(record, 'nameKey', label, url, status),
    categories: readDomains(record.categories, label, url, status),
    compatible: record.compatible,
    totalQuantity: readNullableString(
      record,
      'totalQuantity',
      label,
      url,
      status,
    ),
    unit: readNullableString(record, 'unit', label, url, status),
    lowStock: readNullableBoolean(record, 'lowStock', label, url, status),
    locations: record.locations.map((entry) =>
      parseRollupLocation(entry, label, url, status),
    ),
  };
}

function parseRollupLocation(
  value: unknown,
  label: string,
  url: string,
  status: number,
): PantryRollupLocationResponse {
  const record = objectBody(value, label, url, status);
  return {
    itemId: readString(record, 'itemId', label, url, status),
    locationId: readString(record, 'locationId', label, url, status),
    locationName: readString(record, 'locationName', label, url, status),
    quantity: readString(record, 'quantity', label, url, status),
    unit: readString(record, 'unit', label, url, status),
    quantityInTotalUnit: readNullableString(
      record,
      'quantityInTotalUnit',
      label,
      url,
      status,
    ),
  };
}

function parseConsume(
  body: unknown,
  label: string,
  url: string,
  status: number,
): PantryConsumeResponse {
  const record = objectBody(body, label, url, status);
  if (!Array.isArray(record.drawn) || !Array.isArray(record.items)) {
    throw parseError(
      label,
      url,
      status,
      'returned a consume result that is not complete.',
    );
  }
  return {
    groupKey: readString(record, 'groupKey', label, url, status),
    foodId: readNullableString(record, 'foodId', label, url, status),
    name: readString(record, 'name', label, url, status),
    requestedQuantity: readString(
      record,
      'requestedQuantity',
      label,
      url,
      status,
    ),
    requestedUnit: readString(record, 'requestedUnit', label, url, status),
    drawn: record.drawn.map((entry) => parseDraw(entry, label, url, status)),
    items: record.items.map((entry) => parseItem(entry, label, url, status)),
  };
}

function parseDraw(
  value: unknown,
  label: string,
  url: string,
  status: number,
): PantryDrawResponse {
  const record = objectBody(value, label, url, status);
  return {
    itemId: readString(record, 'itemId', label, url, status),
    locationId: readString(record, 'locationId', label, url, status),
    locationName: readString(record, 'locationName', label, url, status),
    quantity: readString(record, 'quantity', label, url, status),
    unit: readString(record, 'unit', label, url, status),
    requestedQuantity: readString(
      record,
      'requestedQuantity',
      label,
      url,
      status,
    ),
    requestedUnit: readString(record, 'requestedUnit', label, url, status),
  };
}

function readDomains(
  value: unknown,
  label: string,
  url: string,
  status: number,
): PantryDomain[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw parseError(
      label,
      url,
      status,
      'returned categories that are not a list.',
    );
  }
  const domains: PantryDomain[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string' || !isPantryDomain(entry)) {
      throw parseError(
        label,
        url,
        status,
        `returned a category outside ${PANTRY_DOMAINS.join(', ')}.`,
      );
    }
    domains.push(entry);
  }
  return domains;
}

function readNullableBoolean(
  record: Record<string, unknown>,
  key: string,
  label: string,
  url: string,
  status: number,
): boolean | null {
  const value = record[key];
  if (value === null) {
    return null;
  }
  if (typeof value !== 'boolean') {
    throw parseError(
      label,
      url,
      status,
      `returned ${key} that is not true, false, or null.`,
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

function pantryId(baseUrl: string, id: string, label: string): string {
  if (!ID.test(id)) {
    throw clientError(
      baseUrl,
      '/pantry',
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
    throw clientError(baseUrl, '/pantry', `${label} is required.`);
  }
  if (trimmed.length > max) {
    throw clientError(
      baseUrl,
      '/pantry',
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
      '/pantry',
      `${label} must be a positive number with up to 6 decimal places.`,
    );
  }
  return trimmed;
}

function nonNegativeDecimal(
  baseUrl: string,
  value: string,
  label: string,
): string {
  const trimmed = value.trim();
  if (!DECIMAL.test(trimmed)) {
    throw clientError(
      baseUrl,
      '/pantry',
      `${label} must be zero or a positive number with up to 6 decimal places.`,
    );
  }
  return trimmed;
}

function unitId(baseUrl: string, value: string): UnitId {
  if (!isUnitId(value)) {
    throw clientError(
      baseUrl,
      '/pantry',
      `Unit "${value}" is not a Vita unit.`,
    );
  }
  return value;
}

function isoDate(baseUrl: string, value: string): string {
  const trimmed = value.trim();
  const match = DATE.exec(trimmed);
  if (match === null) {
    throw clientError(baseUrl, '/pantry', 'Expiry must be a YYYY-MM-DD date.');
  }
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  if (date.toISOString().slice(0, 10) !== trimmed) {
    throw clientError(baseUrl, '/pantry', 'Expiry must be a YYYY-MM-DD date.');
  }
  return trimmed;
}

function categories(
  baseUrl: string,
  values: readonly string[],
): PantryDomain[] {
  if (values.length === 0) {
    throw clientError(
      baseUrl,
      '/pantry',
      'Categories must include at least one domain.',
    );
  }
  const domains: PantryDomain[] = [];
  for (const value of values) {
    const key = value.trim().toLowerCase();
    const domain = key === 'edible' ? 'food' : key;
    if (!isPantryDomain(domain)) {
      throw clientError(
        baseUrl,
        '/pantry',
        `Category "${value}" is not a pantry domain.`,
      );
    }
    domains.push(domain);
  }
  return domains;
}

function sortOrder(baseUrl: string, value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 1_000_000) {
    throw clientError(
      baseUrl,
      '/pantry',
      'Sort order must be a whole number from 0 through 1000000.',
    );
  }
  return value;
}

function categoryQuery(baseUrl: string, value: string): string {
  const trimmed = value.trim().toLowerCase();
  if (trimmed === 'all' || trimmed === 'food' || trimmed === 'edible') {
    return trimmed;
  }
  const parts = trimmed
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '');
  if (parts.length === 0 || parts.some((part) => !CATEGORY_PARTS.has(part))) {
    throw clientError(
      baseUrl,
      '/pantry/items',
      'Category is not a pantry domain.',
    );
  }
  return parts.join(',');
}

function expiringDays(baseUrl: string, value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 3650) {
    throw clientError(
      baseUrl,
      '/pantry/items',
      'expiringWithinDays must be a whole number of days from 0 through 3650.',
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

async function readJson<T>(
  deps: PantryClientDeps,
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
  deps: PantryClientDeps,
  path: string,
  label: string,
  init: { method: string; body?: string; json?: boolean; signal?: AbortSignal },
): Promise<void> {
  const url = `${deps.baseUrl}${path}`;
  const response = await request(deps, url, {
    method: init.method,
    headers:
      init.json === true
        ? {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          }
        : { Accept: 'application/json' },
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
}

async function request(
  deps: PantryClientDeps,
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
