import type {
  WorkspaceRestoreFailure,
  WorkspaceStateDocument,
} from '@vita/contracts';
import { PlatformInputError } from '../platform/platform-http.js';
import { isRecord } from '../platform/platform-http.js';

/** The only workspace document version this API stores and restores. */
export const WORKSPACE_SCHEMA_VERSION = 1;

/** Phase 1 workspace. A later named workspace uses another key. */
export const DEFAULT_WORKSPACE_KEY = 'default';

const MAX_DESTINATION = 512;
const MAX_ID = 128;
const MAX_SORT = 128;
const MAX_TABS = 50;
const MAX_TAB = 256;
const MAX_FILTERS = 50;
const MAX_FILTER_KEY = 64;
const MAX_FILTER_VALUE = 256;

const DOCUMENT_KEYS = [
  'schemaVersion',
  'destination',
  'selectedRecordId',
  'tabs',
  'filters',
  'sort',
  'scroll',
] as const;

/**
 * Normalized key names that must not appear anywhere in workspace JSON.
 * Food-log notes, symptoms, credentials, tokens, and private shopping
 * content are rejected on write and discarded on read.
 */
const FORBIDDEN_KEYS = new Set([
  'password',
  'passwordhash',
  'passwd',
  'secret',
  'token',
  'accesstoken',
  'refreshtoken',
  'apitoken',
  'apikey',
  'credential',
  'credentials',
  'sessiontoken',
  'sessionsecret',
  'authorization',
  'note',
  'notes',
  'symptom',
  'symptoms',
  'foodlognote',
  'privatenote',
  'shoppingnote',
  'privateitem',
]);

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export class WorkspaceDocumentError extends PlatformInputError {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceDocumentError';
  }
}

export type StoredWorkspace =
  | { ok: true; state: WorkspaceStateDocument }
  | {
      ok: false;
      reason: Extract<WorkspaceRestoreFailure, 'unknown-version' | 'invalid'>;
    };

export function emptyWorkspaceState(): WorkspaceStateDocument {
  return {
    schemaVersion: WORKSPACE_SCHEMA_VERSION,
    destination: null,
    selectedRecordId: null,
    tabs: [],
    filters: {},
    sort: null,
    scroll: null,
  };
}

/** Parse a client body. Unknown versions and forbidden fields are rejected. */
export function parseWorkspaceWrite(body: unknown): WorkspaceStateDocument {
  const parsed = parseDocument(body);
  if (!parsed.ok) {
    if (parsed.reason === 'unknown-version') {
      const version = isRecord(body) ? body.schemaVersion : undefined;
      throw new WorkspaceDocumentError(
        `Workspace schemaVersion ${JSON.stringify(version)} is not supported.`,
      );
    }
    throw new WorkspaceDocumentError(
      parsed.message ?? 'Workspace state is not a valid document.',
    );
  }
  return parsed.state;
}

/**
 * Parse a stored row. Invalid, forbidden, or unknown-version JSON becomes
 * a landing reason. This does not throw.
 */
export function parseStoredWorkspace(
  columnVersion: unknown,
  state: unknown,
): StoredWorkspace {
  const column = versionKind(columnVersion);
  const jsonVersion = isRecord(state) ? state.schemaVersion : undefined;
  const json = versionKind(jsonVersion);
  if (column === 'unknown' || json === 'unknown') {
    return { ok: false, reason: 'unknown-version' };
  }
  if (column === 'invalid' || json === 'invalid') {
    return { ok: false, reason: 'invalid' };
  }
  if (columnVersion !== jsonVersion) {
    return { ok: false, reason: 'invalid' };
  }
  const parsed = parseDocument(state);
  if (!parsed.ok) {
    return { ok: false, reason: parsed.reason };
  }
  return { ok: true, state: parsed.state };
}

type ParseDocument =
  | { ok: true; state: WorkspaceStateDocument }
  | { ok: false; reason: 'unknown-version' | 'invalid'; message?: string };

function parseDocument(body: unknown): ParseDocument {
  if (!isRecord(body)) {
    return {
      ok: false,
      reason: 'invalid',
      message: 'Workspace state must be a JSON object.',
    };
  }
  const forbidden = findForbidden(body, '');
  if (forbidden !== null) {
    return {
      ok: false,
      reason: 'invalid',
      message: forbidden.message,
    };
  }
  const extras = Object.keys(body).filter(
    (key) => !(DOCUMENT_KEYS as readonly string[]).includes(key),
  );
  if (extras.length > 0) {
    return {
      ok: false,
      reason: 'invalid',
      message: `Workspace state includes fields outside the document: ${extras.sort().join(', ')}.`,
    };
  }
  const version = versionKind(body.schemaVersion);
  if (version === 'unknown') {
    return { ok: false, reason: 'unknown-version' };
  }
  if (version === 'invalid') {
    return {
      ok: false,
      reason: 'invalid',
      message:
        'Workspace schemaVersion must be an integer greater than or equal to 1.',
    };
  }
  const destination = parseNullableText(
    body.destination,
    'destination',
    MAX_DESTINATION,
  );
  if (!destination.ok) {
    return destination.failure;
  }
  const selectedRecordId = parseNullableText(
    body.selectedRecordId,
    'selectedRecordId',
    MAX_ID,
  );
  if (!selectedRecordId.ok) {
    return selectedRecordId.failure;
  }
  const sort = parseNullableText(body.sort, 'sort', MAX_SORT);
  if (!sort.ok) {
    return sort.failure;
  }
  const tabs = parseTabs(body.tabs);
  if (!tabs.ok) {
    return tabs.failure;
  }
  const filters = parseFilters(body.filters);
  if (!filters.ok) {
    return filters.failure;
  }
  const scroll = parseScroll(body.scroll);
  if (!scroll.ok) {
    return scroll.failure;
  }
  return {
    ok: true,
    state: {
      schemaVersion: WORKSPACE_SCHEMA_VERSION,
      destination: destination.value,
      selectedRecordId: selectedRecordId.value,
      tabs: tabs.value,
      filters: filters.value,
      sort: sort.value,
      scroll: scroll.value,
    },
  };
}

function versionKind(value: unknown): 'current' | 'unknown' | 'invalid' {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    return 'invalid';
  }
  if (value !== WORKSPACE_SCHEMA_VERSION) {
    return 'unknown';
  }
  return 'current';
}

type TextResult =
  { ok: true; value: string | null } | { ok: false; failure: ParseDocument };

function parseNullableText(
  value: unknown,
  field: string,
  max: number,
): TextResult {
  if (value === null) {
    return { ok: true, value: null };
  }
  if (typeof value !== 'string' || value.trim() === '' || value.length > max) {
    return {
      ok: false,
      failure: {
        ok: false,
        reason: 'invalid',
        message: `Workspace state ${field} must be a non-empty string or null.`,
      },
    };
  }
  return { ok: true, value };
}

function parseTabs(
  value: unknown,
): { ok: true; value: string[] } | { ok: false; failure: ParseDocument } {
  if (!Array.isArray(value) || value.length > MAX_TABS) {
    return {
      ok: false,
      failure: {
        ok: false,
        reason: 'invalid',
        message: 'Workspace state tabs must be a list of strings.',
      },
    };
  }
  const tabs: string[] = [];
  for (const entry of value) {
    if (
      typeof entry !== 'string' ||
      entry.trim() === '' ||
      entry.length > MAX_TAB
    ) {
      return {
        ok: false,
        failure: {
          ok: false,
          reason: 'invalid',
          message: 'Workspace state tabs must be a list of strings.',
        },
      };
    }
    tabs.push(entry);
  }
  return { ok: true, value: tabs };
}

function parseFilters(
  value: unknown,
):
  | { ok: true; value: { [key: string]: string } }
  | { ok: false; failure: ParseDocument } {
  if (!isRecord(value)) {
    return {
      ok: false,
      failure: {
        ok: false,
        reason: 'invalid',
        message: 'Workspace state filters must be an object of strings.',
      },
    };
  }
  const keys = Object.keys(value);
  if (keys.length > MAX_FILTERS) {
    return {
      ok: false,
      failure: {
        ok: false,
        reason: 'invalid',
        message: 'Workspace state filters must be an object of strings.',
      },
    };
  }
  const filters: { [key: string]: string } = {};
  for (const key of keys) {
    const entry = value[key];
    if (
      key.trim() === '' ||
      key.length > MAX_FILTER_KEY ||
      typeof entry !== 'string' ||
      entry.length > MAX_FILTER_VALUE
    ) {
      return {
        ok: false,
        failure: {
          ok: false,
          reason: 'invalid',
          message: 'Workspace state filters must be an object of strings.',
        },
      };
    }
    filters[key] = entry;
  }
  return { ok: true, value: filters };
}

function parseScroll(
  value: unknown,
): { ok: true; value: number | null } | { ok: false; failure: ParseDocument } {
  if (value === null) {
    return { ok: true, value: null };
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return {
      ok: false,
      failure: {
        ok: false,
        reason: 'invalid',
        message:
          'Workspace state scroll must be a non-negative number or null.',
      },
    };
  }
  return { ok: true, value };
}

function findForbidden(
  value: unknown,
  path: string,
): { message: string } | null {
  if (typeof value === 'string' && secretValue(value)) {
    const field = path === '' ? 'state' : path;
    return {
      message: `Workspace state field "${field}" cannot store a credential or token.`,
    };
  }
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const found = findForbidden(value[index], `${path}[${index}]`);
      if (found !== null) {
        return found;
      }
    }
    return null;
  }
  if (!isRecord(value)) {
    return null;
  }
  for (const key of Object.keys(value)) {
    const next = path === '' ? key : `${path}.${key}`;
    if (BLOCKED_KEYS.has(key) || FORBIDDEN_KEYS.has(normalizeKey(key))) {
      return {
        message: `Workspace state field "${next}" cannot be stored.`,
      };
    }
    const found = findForbidden(value[key], next);
    if (found !== null) {
      return found;
    }
  }
  return null;
}

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function secretValue(value: string): boolean {
  return (
    /(postgres(?:ql)?|redis):\/\//i.test(value) || /bearer\s+\S+/i.test(value)
  );
}
