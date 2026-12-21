import type {
  CommandDispatchResponse,
  CommandMatchHit,
  CommandSummary,
  JsonValue,
  ResolvedSetting,
  SearchResponse,
  WidgetDataResponse,
  WidgetSummary,
  WorkspaceResponse,
  WorkspaceStateBody,
} from '@vita/types';
import { ApiClientError, isAbortError } from './api-error.js';

type FetchImpl = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface PlatformDeps {
  baseUrl: string;
  fetchImpl: FetchImpl;
}

export interface CommandDispatchInput {
  input?: { [key: string]: string | number | boolean | null };
  confirm?: boolean;
  context?: {
    scope: 'global' | 'module' | 'route' | 'selection';
    moduleId: string | null;
    route: string | null;
    selectionId: string | null;
  };
}

export interface SampleNoteBody {
  id: string;
  title: string;
  fileAssetId: string | null;
}

export interface CreateSampleNoteInput {
  title: string;
  fileAssetId?: string | null;
}

const MODULE_ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

export function listCommands(
  deps: PlatformDeps,
  signal?: AbortSignal,
): Promise<CommandSummary[]> {
  return readJson(deps, '/commands', 'GET', signal, parseCommandList);
}

export function matchCommands(
  deps: PlatformDeps,
  query: string,
  signal?: AbortSignal,
): Promise<CommandMatchHit[]> {
  const path = `/commands/match?q=${encodeURIComponent(query)}`;
  return readJson(deps, path, 'GET', signal, parseCommandMatches);
}

export function dispatchCommand(
  deps: PlatformDeps,
  id: string,
  input: CommandDispatchInput,
  signal?: AbortSignal,
): Promise<CommandDispatchResponse> {
  return sendJson(
    deps,
    `/commands/${encodeURIComponent(id)}/dispatch`,
    input,
    signal,
    parseDispatch,
  );
}

export function listWidgets(
  deps: PlatformDeps,
  signal?: AbortSignal,
): Promise<WidgetSummary[]> {
  return readJson(deps, '/widgets', 'GET', signal, parseWidgetList);
}

export function loadWidgetData(
  deps: PlatformDeps,
  id: string,
  body: {
    config?: { [key: string]: string | number | boolean | null };
    configVersion?: number;
  },
  signal?: AbortSignal,
): Promise<WidgetDataResponse> {
  return sendJson(
    deps,
    `/widgets/${encodeURIComponent(id)}/data`,
    body,
    signal,
    parseWidgetData,
  );
}

export function searchRecords(
  deps: PlatformDeps,
  query: string,
  signal?: AbortSignal,
): Promise<SearchResponse> {
  return readJson(
    deps,
    `/search?q=${encodeURIComponent(query)}`,
    'GET',
    signal,
    parseSearch,
  );
}

export function readWorkspace(
  deps: PlatformDeps,
  moduleId: string,
  signal?: AbortSignal,
): Promise<WorkspaceResponse> {
  requireModuleId(moduleId);
  return readJson(
    deps,
    `/workspace/${moduleId}`,
    'GET',
    signal,
    parseWorkspace,
  );
}

export function writeWorkspace(
  deps: PlatformDeps,
  moduleId: string,
  state: WorkspaceStateBody,
  signal?: AbortSignal,
): Promise<WorkspaceResponse> {
  requireModuleId(moduleId);
  return sendJson(
    deps,
    `/workspace/${moduleId}`,
    state,
    signal,
    parseWorkspace,
  );
}

export function readSetting(
  deps: PlatformDeps,
  key: string,
  signal?: AbortSignal,
): Promise<ResolvedSetting> {
  return readJson(
    deps,
    `/settings/values/${encodeURIComponent(key)}`,
    'GET',
    signal,
    parseSetting,
  );
}

export function writeSetting(
  deps: PlatformDeps,
  key: string,
  value: string | number | boolean,
  signal?: AbortSignal,
): Promise<ResolvedSetting> {
  return sendJson(
    deps,
    `/settings/values/${encodeURIComponent(key)}`,
    { value },
    signal,
    parseSetting,
  );
}

export function listSampleNotes(
  deps: PlatformDeps,
  signal?: AbortSignal,
): Promise<SampleNoteBody[]> {
  return readJson(deps, '/sample/notes', 'GET', signal, (body) => {
    if (!isRecord(body) || !Array.isArray(body.notes)) {
      throw new Error('Sample notes response must include a notes list.');
    }
    return body.notes.map((entry) => parseSampleNote(entry));
  });
}

export function createSampleNote(
  deps: PlatformDeps,
  input: CreateSampleNoteInput,
  signal?: AbortSignal,
): Promise<SampleNoteBody> {
  return sendJson(deps, '/sample/notes', input, signal, parseSampleNote);
}

async function readJson<T>(
  deps: PlatformDeps,
  path: string,
  method: 'GET',
  signal: AbortSignal | undefined,
  parse: (body: unknown) => T,
): Promise<T> {
  const url = `${deps.baseUrl}${path}`;
  const response = await request(deps, url, {
    method,
    headers: { Accept: 'application/json' },
    credentials: 'include',
    cache: 'no-store',
    signal,
  });
  return finish(response, url, parse);
}

async function sendJson<T>(
  deps: PlatformDeps,
  path: string,
  body: unknown,
  signal: AbortSignal | undefined,
  parse: (body: unknown) => T,
): Promise<T> {
  const url = `${deps.baseUrl}${path}`;
  const response = await request(deps, url, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    credentials: 'include',
    cache: 'no-store',
    body: JSON.stringify(body),
    signal,
  });
  if (path.startsWith('/workspace/') || path.startsWith('/settings/')) {
    return finish(
      response,
      url,
      parse,
      path.startsWith('/workspace/') ? 'PUT' : 'PUT',
    );
  }
  return finish(response, url, parse);
}

async function request(
  deps: PlatformDeps,
  url: string,
  init: RequestInit,
): Promise<Response> {
  const method = init.method ?? 'GET';
  if (url.includes('/workspace/') && method === 'POST') {
    init = { ...init, method: 'PUT' };
  }
  if (url.includes('/settings/values/') && method === 'POST') {
    init = { ...init, method: 'PUT' };
  }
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

async function finish<T>(
  response: Response,
  url: string,
  parse: (body: unknown) => T,
  methodLabel?: string,
): Promise<T> {
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    const label = methodLabel ?? 'GET';
    throw new ApiClientError(
      `${label} ${pathOf(url)} failed (${response.status})${clip(detail)}.`,
      { status: response.status, url },
    );
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch (error: unknown) {
    if (isAbortError(error)) {
      throw error;
    }
    throw new ApiClientError(
      `${pathOf(url)} returned a body that is not JSON.`,
      {
        status: response.status,
        url,
        cause: error,
      },
    );
  }
  try {
    return parse(body);
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Invalid response.';
    throw new ApiClientError(message, { status: response.status, url });
  }
}

function pathOf(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

function clip(detail: string): string {
  const trimmed = detail.trim();
  if (trimmed === '') {
    return '';
  }
  return `: ${trimmed.slice(0, 200)}`;
}

function requireModuleId(moduleId: string): void {
  if (!MODULE_ID.test(moduleId)) {
    throw new ApiClientError(
      `Module id "${moduleId}" must be lowercase kebab-case.`,
      {
        status: null,
        url: '',
      },
    );
  }
}

function parseCommandList(body: unknown): CommandSummary[] {
  if (!Array.isArray(body)) {
    throw new Error('Command list must be an array.');
  }
  return body.map((entry) => parseCommand(entry));
}

function parseCommandMatches(body: unknown): CommandMatchHit[] {
  if (!Array.isArray(body)) {
    throw new Error('Command matches must be an array.');
  }
  return body.map((entry) => {
    const command = parseCommand(entry);
    if (!isRecord(entry) || typeof entry.score !== 'number') {
      throw new Error('Command match is missing a score.');
    }
    return { ...command, score: entry.score };
  });
}

function parseCommand(body: unknown): CommandSummary {
  if (!isRecord(body)) {
    throw new Error('Command must be an object.');
  }
  const policy = body.contextPolicy;
  if (policy !== 'resolve' && policy !== 'prompt' && policy !== 'unavailable') {
    throw new Error('Command contextPolicy is not supported.');
  }
  return {
    id: requiredString(body, 'id'),
    title: requiredString(body, 'title'),
    description: requiredString(body, 'description'),
    aliases: stringArray(body.aliases),
    moduleId: requiredString(body, 'moduleId'),
    category: requiredString(body, 'category'),
    contexts: stringArray(body.contexts),
    permission: requiredString(body, 'permission'),
    input: isRecord(body.input) ? (body.input as CommandSummary['input']) : {},
    contextPolicy: policy,
    confirm: body.confirm === true,
  };
}

function parseDispatch(body: unknown): CommandDispatchResponse {
  if (!isRecord(body) || typeof body.status !== 'string') {
    throw new Error('Command dispatch response must include a status.');
  }
  if (body.status === 'completed' && isRecord(body.output)) {
    return { status: 'completed', output: asJsonObject(body.output) };
  }
  if (body.status === 'prompt' && Array.isArray(body.missing)) {
    return {
      status: 'prompt',
      missing: body.missing.filter(
        (entry): entry is string => typeof entry === 'string',
      ),
      explanation: typeof body.explanation === 'string' ? body.explanation : '',
    };
  }
  if (body.status === 'unavailable') {
    return {
      status: 'unavailable',
      explanation: typeof body.explanation === 'string' ? body.explanation : '',
    };
  }
  if (body.status === 'confirmation-required') {
    return {
      status: 'confirmation-required',
      explanation: typeof body.explanation === 'string' ? body.explanation : '',
    };
  }
  throw new Error('Command dispatch status is not supported.');
}

function parseWidgetList(body: unknown): WidgetSummary[] {
  if (!Array.isArray(body)) {
    throw new Error('Widget list must be an array.');
  }
  return body.map((entry) => {
    if (!isRecord(entry)) {
      throw new Error('Widget must be an object.');
    }
    return {
      id: requiredString(entry, 'id'),
      moduleId: requiredString(entry, 'moduleId'),
      title: requiredString(entry, 'title'),
      description: requiredString(entry, 'description'),
      icon: requiredString(entry, 'icon'),
      sizes: stringArray(entry.sizes),
      configSchema: asJsonObject(entry.configSchema),
      defaultConfig: asJsonObject(entry.defaultConfig),
      configVersion:
        typeof entry.configVersion === 'number' ? entry.configVersion : 1,
      permission: requiredString(entry, 'permission'),
    };
  });
}

function parseWidgetData(body: unknown): WidgetDataResponse {
  if (!isRecord(body)) {
    throw new Error('Widget data must be an object.');
  }
  const state = body.state;
  if (
    state !== 'loading' &&
    state !== 'empty' &&
    state !== 'error' &&
    state !== 'restricted' &&
    state !== 'ready'
  ) {
    throw new Error('Widget state is not supported.');
  }
  const rows = Array.isArray(body.rows) ? body.rows : [];
  return {
    id: requiredString(body, 'id'),
    moduleId: requiredString(body, 'moduleId'),
    state,
    rows: rows.map((row) => {
      if (!isRecord(row)) {
        throw new Error('Widget row must be an object.');
      }
      return {
        id: requiredString(row, 'id'),
        title: requiredString(row, 'title'),
        snippet: typeof row.snippet === 'string' ? row.snippet : null,
      };
    }),
    message: typeof body.message === 'string' ? body.message : null,
    config: asJsonObject(body.config),
    configVersion:
      typeof body.configVersion === 'number' ? body.configVersion : 1,
    configDiscarded: body.configDiscarded === true,
  };
}

function parseSearch(body: unknown): SearchResponse {
  if (!isRecord(body) || !Array.isArray(body.hits)) {
    throw new Error('Search response must include hits.');
  }
  return {
    query: typeof body.query === 'string' ? body.query : '',
    hits: body.hits.map((hit) => {
      if (!isRecord(hit)) {
        throw new Error('Search hit must be an object.');
      }
      return {
        providerId: requiredString(hit, 'providerId'),
        moduleId: requiredString(hit, 'moduleId'),
        recordType: requiredString(hit, 'recordType'),
        id: requiredString(hit, 'id'),
        title: requiredString(hit, 'title'),
        snippet: typeof hit.snippet === 'string' ? hit.snippet : null,
        score: typeof hit.score === 'number' ? hit.score : 0,
      };
    }),
  };
}

function parseWorkspace(body: unknown): WorkspaceResponse {
  if (!isRecord(body) || typeof body.status !== 'string') {
    throw new Error('Workspace response must include a status.');
  }
  if (body.status === 'landing') {
    const reason = body.reason;
    if (
      reason !== 'unknown-version' &&
      reason !== 'missing-record' &&
      reason !== 'unauthorized' &&
      reason !== 'invalid'
    ) {
      throw new Error('Workspace landing reason is not supported.');
    }
    return { status: 'landing', reason };
  }
  if (body.status === 'restored' && isRecord(body.state)) {
    return { status: 'restored', state: parseWorkspaceState(body.state) };
  }
  throw new Error('Workspace response is not supported.');
}

function parseWorkspaceState(
  body: Record<string, unknown>,
): WorkspaceStateBody {
  const filters: { [key: string]: string } = {};
  if (isRecord(body.filters)) {
    for (const [key, value] of Object.entries(body.filters)) {
      if (typeof value === 'string') {
        filters[key] = value;
      }
    }
  }
  return {
    schemaVersion:
      typeof body.schemaVersion === 'number' ? body.schemaVersion : 1,
    destination: typeof body.destination === 'string' ? body.destination : null,
    selectedRecordId:
      typeof body.selectedRecordId === 'string' ? body.selectedRecordId : null,
    tabs: stringArray(body.tabs),
    filters,
    sort: typeof body.sort === 'string' ? body.sort : null,
    scroll: typeof body.scroll === 'number' ? body.scroll : null,
  };
}

function parseSetting(body: unknown): ResolvedSetting {
  if (!isRecord(body)) {
    throw new Error('Setting response must be an object.');
  }
  const source = body.source;
  const declaredScope = body.declaredScope;
  if (
    source !== 'default' &&
    source !== 'instance' &&
    source !== 'household' &&
    source !== 'module' &&
    source !== 'user'
  ) {
    throw new Error('Setting source is not supported.');
  }
  if (
    declaredScope !== 'instance' &&
    declaredScope !== 'household' &&
    declaredScope !== 'module' &&
    declaredScope !== 'user'
  ) {
    throw new Error('Setting scope is not supported.');
  }
  const value = body.value;
  if (
    typeof value !== 'string' &&
    typeof value !== 'number' &&
    typeof value !== 'boolean' &&
    value !== null
  ) {
    throw new Error('Setting value is not supported.');
  }
  return {
    key: requiredString(body, 'key'),
    value,
    source,
    declaredScope,
  };
}

function parseSampleNote(body: unknown): SampleNoteBody {
  if (!isRecord(body)) {
    throw new Error('Sample note must be an object.');
  }
  return {
    id: requiredString(body, 'id'),
    title: requiredString(body, 'title'),
    fileAssetId: typeof body.fileAssetId === 'string' ? body.fileAssetId : null,
  };
}

function requiredString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${key} must be a non-empty string.`);
  }
  return value;
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is string => typeof entry === 'string');
}

function asJsonObject(value: unknown): { [key: string]: JsonValue } {
  if (!isRecord(value)) {
    return {};
  }
  return value as { [key: string]: JsonValue };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
