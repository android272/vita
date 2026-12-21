import type {
  JsonValue,
  SettingScope,
  SettingsContract,
} from '@vita/contracts';
import { InvalidStoredSettingError } from './setting-errors.js';
import {
  isSecuritySettingKey,
  SETTING_SCOPE_PRECEDENCE,
} from './setting-key.js';
import { settingValueMatches } from './setting-value.js';

/** Values already loaded for one key. A missing property means no row. */
export interface StoredSettingScopes {
  user?: JsonValue;
  module?: JsonValue;
  household?: JsonValue;
  instance?: JsonValue;
}

export interface DeclaredSettingResolution {
  value: JsonValue;
  source: SettingScope | 'default';
}

/**
 * Resolves one declared setting.
 * Precedence starts at the declaration's scope and walks toward instance,
 * then the declared default. A more specific scope is ignored, so a user
 * value cannot override a household, module, or instance setting.
 * A user value is also ignored for a security key.
 */
export function resolveDeclaredSetting(
  declaration: SettingsContract,
  stored: StoredSettingScopes,
): DeclaredSettingResolution {
  if (!settingValueMatches(declaration.default, declaration.type)) {
    throw new Error(
      `Setting ${declaration.key} default does not match type ${declaration.type}.`,
    );
  }
  for (const scope of resolutionScopes(declaration)) {
    if (!Object.prototype.hasOwnProperty.call(stored, scope)) {
      continue;
    }
    const value = stored[scope];
    if (value === undefined) {
      continue;
    }
    if (!settingValueMatches(value, declaration.type)) {
      throw new InvalidStoredSettingError(
        declaration.key,
        `Stored setting ${declaration.key} at ${scope} must be a ${declaration.type}.`,
      );
    }
    return { value, source: scope };
  }
  return { value: declaration.default, source: 'default' };
}

/** Scopes consulted for this declaration, most specific first. */
export function resolutionScopes(
  declaration: SettingsContract,
): readonly SettingScope[] {
  const start = SETTING_SCOPE_PRECEDENCE.indexOf(declaration.scope);
  if (start === -1) {
    throw new Error(
      `Setting ${declaration.key} has unknown scope "${declaration.scope}".`,
    );
  }
  const scopes = SETTING_SCOPE_PRECEDENCE.slice(start);
  if (declaration.scope === 'user' && isSecuritySettingKey(declaration.key)) {
    return scopes.filter((scope) => scope !== 'user');
  }
  return scopes;
}

/** A user row applies only to a user-scoped setting that is not a security key. */
export function userValueApplies(declaration: SettingsContract): boolean {
  return declaration.scope === 'user' && !isSecuritySettingKey(declaration.key);
}
