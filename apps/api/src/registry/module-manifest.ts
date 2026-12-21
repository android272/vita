import {
  MODULE_ID_PATTERN,
  ModuleManifestParseError,
  isModuleId,
  parseModuleManifest as parseContractManifest,
  type ModuleManifest,
} from '@vita/contracts';
import {
  InvalidModuleIdError,
  InvalidModuleManifestError,
} from './module-errors.js';

/** Lowercase kebab-case. `recipes` and `meal-planning` match. `Recipes` does not. */
export const MODULE_ID = MODULE_ID_PATTERN;

export function parseModuleId(moduleId: string): string {
  if (!isModuleId(moduleId)) {
    throw new InvalidModuleIdError(moduleId);
  }
  return moduleId;
}

/**
 * Parse a manifest and stop startup on failure.
 * The schema lives in `@vita/contracts`. This wrapper keeps the API error type.
 */
export function parseModuleManifest(
  value: unknown,
  source: string,
): ModuleManifest {
  try {
    return parseContractManifest(value, source);
  } catch (error: unknown) {
    if (error instanceof ModuleManifestParseError) {
      throw new InvalidModuleManifestError(error.source, error.detail);
    }
    throw error;
  }
}
