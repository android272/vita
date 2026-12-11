import type { ModuleManifest } from '@vita/types';
import {
  InvalidModuleIdError,
  InvalidModuleManifestError,
} from './module-errors.js';

/** Lowercase kebab-case. `recipes` and `meal-planning` match. `Recipes` does not. */
export const MODULE_ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

const MODULE_VERSION = /^[0-9]+\.[0-9]+\.[0-9]+$/;

/**
 * `food_log:read` and `camera` both match. Phase 1 does not interpret these.
 */
const MODULE_PERMISSION = /^[a-z][a-z0-9_]*(:[a-z][a-z0-9_]*)?$/;

const MANIFEST_FIELDS = new Set([
  'id',
  'name',
  'description',
  'version',
  'permissions',
]);

const MAX_MODULE_ID_LENGTH = 64;

export function parseModuleId(moduleId: string): string {
  if (moduleId.length > MAX_MODULE_ID_LENGTH || !MODULE_ID.test(moduleId)) {
    throw new InvalidModuleIdError(moduleId);
  }
  return moduleId;
}

export function parseModuleManifest(
  value: unknown,
  source: string,
): ModuleManifest {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new InvalidModuleManifestError(
      source,
      'Manifest must be a JSON object.',
    );
  }

  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!MANIFEST_FIELDS.has(key)) {
      throw new InvalidModuleManifestError(source, `Unknown field "${key}".`);
    }
  }

  const id = requiredString(record, 'id', source);
  if (id.length > MAX_MODULE_ID_LENGTH || !MODULE_ID.test(id)) {
    throw new InvalidModuleManifestError(
      source,
      `id "${id}" must be lowercase kebab-case.`,
    );
  }

  const name = requiredString(record, 'name', source);
  const description = requiredString(record, 'description', source);
  const version = requiredString(record, 'version', source);
  if (!MODULE_VERSION.test(version)) {
    throw new InvalidModuleManifestError(
      source,
      `version "${version}" must be major.minor.patch.`,
    );
  }

  const manifest: ModuleManifest = { id, name, description, version };
  if (Object.prototype.hasOwnProperty.call(record, 'permissions')) {
    manifest.permissions = parsePermissions(record.permissions, source);
  }
  return manifest;
}

function requiredString(
  record: Record<string, unknown>,
  key: 'id' | 'name' | 'description' | 'version',
  source: string,
): string {
  const value = record[key];
  if (
    typeof value !== 'string' ||
    value.trim() === '' ||
    value !== value.trim()
  ) {
    throw new InvalidModuleManifestError(
      source,
      `${key} must be a non-empty string without surrounding whitespace.`,
    );
  }
  return value;
}

function parsePermissions(value: unknown, source: string): string[] {
  if (!Array.isArray(value)) {
    throw new InvalidModuleManifestError(
      source,
      'permissions must be an array of strings.',
    );
  }

  const permissions: string[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (typeof entry !== 'string' || !MODULE_PERMISSION.test(entry)) {
      throw new InvalidModuleManifestError(
        source,
        'each permission must be lowercase, like food_log:read or camera.',
      );
    }
    if (seen.has(entry)) {
      throw new InvalidModuleManifestError(
        source,
        `permission "${entry}" is listed more than once.`,
      );
    }
    seen.add(entry);
    permissions.push(entry);
  }
  return permissions;
}
