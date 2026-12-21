import type { JsonValue } from './json.js';

/**
 * Settings contract (docs/MODULES.md section 11).
 * Core stores instance, household, module, and user values.
 * A user setting must not grant a permission. Resolution is a later wave.
 * Phase 1 has no per-user unit preference.
 */
export const SETTING_SCOPES = [
  'instance',
  'household',
  'module',
  'user',
] as const;

export type SettingScope = (typeof SETTING_SCOPES)[number];

export const SETTING_VALUE_TYPES = [
  'boolean',
  'string',
  'number',
  'integer',
] as const;

export type SettingValueType = (typeof SETTING_VALUE_TYPES)[number];

export interface SettingsContract {
  /** `<moduleId>.<name>` or `core.<name>`, for example `shopping.restockPantry`. */
  key: string;
  scope: SettingScope;
  type: SettingValueType;
  default: JsonValue;
  description: string;
  /** A permission id declared on the same manifest. */
  writePermission: string;
}
