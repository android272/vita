import type { AuthProfile, ModuleSummary } from '@vita/types';
import { normalizeApiBaseUrl } from './api-base-url.js';
import { ApiClientError, isAbortError } from './api-error.js';
import { parseAuthProfile } from './auth-profile.js';

export { ApiClientError, isAbortError };

/**
 * Hand-written Vita API client.
 * The API does not publish an OpenAPI document, so this client is maintained
 * against the JSON returned by the API (see docs/modules.md and docs/auth.md).
 */

/** Same rule as the module registry: lowercase kebab-case. */
const MODULE_ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const MODULE_VERSION = /^[0-9]+\.[0-9]+\.[0-9]+$/;
const CONNECTION_URL = /(postgres(?:ql)?|redis):\/\/\S+/gi;

export type ApiFetch = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface LoginInput {
  identifier: string;
  password: string;
}

export interface ApiClient {
  listModules(signal?: AbortSignal): Promise<ModuleSummary[]>;
  login(input: LoginInput, signal?: AbortSignal): Promise<AuthProfile>;
  logout(signal?: AbortSignal): Promise<void>;
  me(signal?: AbortSignal): Promise<AuthProfile>;
}

export interface CreateApiClientOptions {
  baseUrl: string;
  fetch?: ApiFetch;
}

export function createApiClient(options: CreateApiClientOptions): ApiClient {
  const baseUrl = normalizeApiBaseUrl(options.baseUrl);
  const fetchImpl: ApiFetch =
    options.fetch ??
    ((input, init) => {
      return globalThis.fetch(input, init);
    });

  return {
    async listModules(signal?: AbortSignal): Promise<ModuleSummary[]> {
      const url = `${baseUrl}/modules`;
      let response: Response;
      try {
        response = await fetchImpl(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          signal,
        });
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

      if (signal?.aborted) {
        throw new DOMException('The operation was aborted.', 'AbortError');
      }

      if (!response.ok) {
        const detail = await readErrorDetail(response);
        throw new ApiClientError(
          `GET /modules failed (${response.status})${detail}.`,
          {
            status: response.status,
            url,
          },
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
          'GET /modules returned a body that is not JSON.',
          {
            status: response.status,
            url,
            cause: error,
          },
        );
      }

      if (signal?.aborted) {
        throw new DOMException('The operation was aborted.', 'AbortError');
      }

      return parseModuleList(body, url, response.status);
    },

    async login(input: LoginInput, signal?: AbortSignal): Promise<AuthProfile> {
      const url = `${baseUrl}/auth/login`;
      const response = await send(fetchImpl, url, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify({
          identifier: input.identifier,
          password: input.password,
        }),
        signal,
      });
      return readAuthProfile(response, url);
    },

    async logout(signal?: AbortSignal): Promise<void> {
      const url = `${baseUrl}/auth/logout`;
      const response = await send(fetchImpl, url, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        signal,
      });
      if (!response.ok) {
        const detail = await readErrorDetail(response);
        throw new ApiClientError(
          `POST /auth/logout failed (${response.status})${detail}.`,
          { status: response.status, url },
        );
      }
    },

    async me(signal?: AbortSignal): Promise<AuthProfile> {
      const url = `${baseUrl}/auth/me`;
      const response = await send(fetchImpl, url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        signal,
      });
      return readAuthProfile(response, url);
    },
  };
}

async function send(
  fetchImpl: ApiFetch,
  url: string,
  init: RequestInit,
): Promise<Response> {
  try {
    return await fetchImpl(url, init);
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

async function readAuthProfile(
  response: Response,
  url: string,
): Promise<AuthProfile> {
  if (!response.ok) {
    const detail = await readErrorDetail(response);
    const route = url.endsWith('/auth/me')
      ? 'GET /auth/me'
      : 'POST /auth/login';
    throw new ApiClientError(`${route} failed (${response.status})${detail}.`, {
      status: response.status,
      url,
    });
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch (error: unknown) {
    if (isAbortError(error)) {
      throw error;
    }
    throw new ApiClientError('Auth response was not JSON.', {
      status: response.status,
      url,
      cause: error,
    });
  }
  return parseAuthProfile(body, url, response.status);
}

function parseModuleList(
  value: unknown,
  url: string,
  status: number,
): ModuleSummary[] {
  if (!Array.isArray(value)) {
    throw new ApiClientError('GET /modules did not return a list.', {
      status,
      url,
    });
  }

  const modules: ModuleSummary[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < value.length; index += 1) {
    const summary = parseModuleSummary(value[index], index, url, status);
    if (seen.has(summary.id)) {
      throw new ApiClientError(
        `GET /modules listed "${summary.id}" more than once.`,
        { status, url },
      );
    }
    seen.add(summary.id);
    modules.push(summary);
  }
  return modules;
}

function parseModuleSummary(
  value: unknown,
  index: number,
  url: string,
  status: number,
): ModuleSummary {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ApiClientError(`GET /modules item ${index} must be an object.`, {
      status,
      url,
    });
  }

  const record = value as Record<string, unknown>;
  const id = requiredString(record, 'id', index, url, status);
  if (!MODULE_ID.test(id)) {
    throw new ApiClientError(
      `GET /modules item ${index} id "${id}" must be lowercase kebab-case.`,
      { status, url },
    );
  }

  const name = requiredString(record, 'name', index, url, status);
  const description = requiredString(record, 'description', index, url, status);
  const version = requiredString(record, 'version', index, url, status);
  if (!MODULE_VERSION.test(version)) {
    throw new ApiClientError(
      `GET /modules item ${index} version "${version}" must be major.minor.patch.`,
      { status, url },
    );
  }

  if (typeof record.enabled !== 'boolean') {
    throw new ApiClientError(
      `GET /modules item ${index} enabled must be a boolean.`,
      { status, url },
    );
  }

  return {
    id,
    name,
    description,
    version,
    permissions: parsePermissions(record.permissions, index, url, status),
    enabled: record.enabled,
  };
}

function requiredString(
  record: Record<string, unknown>,
  key: 'id' | 'name' | 'description' | 'version',
  index: number,
  url: string,
  status: number,
): string {
  const value = record[key];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ApiClientError(
      `GET /modules item ${index} ${key} must be a non-empty string.`,
      { status, url },
    );
  }
  return value;
}

function parsePermissions(
  value: unknown,
  index: number,
  url: string,
  status: number,
): string[] {
  if (!Array.isArray(value)) {
    throw new ApiClientError(
      `GET /modules item ${index} permissions must be an array of strings.`,
      { status, url },
    );
  }

  const permissions: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string' || entry.trim() === '') {
      throw new ApiClientError(
        `GET /modules item ${index} permissions must be an array of strings.`,
        { status, url },
      );
    }
    permissions.push(entry);
  }
  return permissions;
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
    // The body is not JSON. Fall through to a clipped plain-text detail.
  }

  const clipped = redactSecrets(trimmed).slice(0, 200);
  return `: ${clipped}`;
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
