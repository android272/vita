import {
  SETTING_DECLARATION_SCOPES,
  SETTING_SOURCES,
  type JsonValue,
  type ResolvedSetting,
  type SettingDeclarationScope,
  type SettingSource,
} from '@vita/types';
import { ApiClientError } from './api-error.js';

const SETTING_KEY = /^[a-z][a-z0-9]*(\.[A-Za-z][A-Za-z0-9]*)+$/;

export function settingUrl(baseUrl: string, key: string): string {
  const url = `${baseUrl}/settings/values/${encodeURIComponent(key)}`;
  if (!SETTING_KEY.test(key)) {
    throw new ApiClientError(
      `Setting key "${key}" must look like "core.theme" or "shopping.restockPantry".`,
      { status: null, url },
    );
  }
  return url;
}

export function parseResolvedSetting(
  value: unknown,
  url: string,
  status: number,
  label: string,
): ResolvedSetting {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ApiClientError(`${label} must be an object.`, { status, url });
  }
  const record = value as Record<string, unknown>;
  const key = requiredString(record.key, `${label} key`, url, status);
  if (!SETTING_KEY.test(key)) {
    throw new ApiClientError(
      `${label} key "${key}" must look like "core.theme" or "shopping.restockPantry".`,
      { status, url },
    );
  }
  if (!Object.prototype.hasOwnProperty.call(record, 'value')) {
    throw new ApiClientError(`${label} must include a value.`, {
      status,
      url,
    });
  }
  const source = requiredString(record.source, `${label} source`, url, status);
  if (!isSettingSource(source)) {
    throw new ApiClientError(
      `${label} source "${source}" is not a settings tier.`,
      { status, url },
    );
  }
  const declaredScope = requiredString(
    record.declaredScope,
    `${label} declaredScope`,
    url,
    status,
  );
  if (!isDeclarationScope(declaredScope)) {
    throw new ApiClientError(
      `${label} declaredScope "${declaredScope}" is not a setting scope.`,
      { status, url },
    );
  }
  return {
    key,
    value: parseJsonValue(record.value, `${label} value`, url, status),
    source,
    declaredScope,
  };
}

function isSettingSource(value: string): value is SettingSource {
  return (SETTING_SOURCES as readonly string[]).includes(value);
}

function isDeclarationScope(value: string): value is SettingDeclarationScope {
  return (SETTING_DECLARATION_SCOPES as readonly string[]).includes(value);
}

function requiredString(
  value: unknown,
  label: string,
  url: string,
  status: number,
): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ApiClientError(`${label} must be a non-empty string.`, {
      status,
      url,
    });
  }
  return value;
}

function parseJsonValue(
  value: unknown,
  label: string,
  url: string,
  status: number,
): JsonValue {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new ApiClientError(`${label} must be a finite number.`, {
        status,
        url,
      });
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item, index) =>
      parseJsonValue(item, `${label}[${index}]`, url, status),
    );
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const parsed: { [key: string]: JsonValue } = {};
    for (const key of Object.keys(record)) {
      parsed[key] = parseJsonValue(record[key], `${label}.${key}`, url, status);
    }
    return parsed;
  }
  throw new ApiClientError(`${label} must be JSON.`, { status, url });
}
