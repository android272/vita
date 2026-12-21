import type { SettingScope } from '@vita/contracts';
import { UNIT_SYSTEM_SETTING_KEYS } from '../units/unit-system-key.js';

/** Owner prefix for Vita Core settings, for example `core.theme`. */
export const CORE_SETTING_OWNER = 'core';

/**
 * Precedence for a non-security value, most specific first.
 * A user value never grants a permission or weakens shopping visibility.
 */
export const SETTING_SCOPE_PRECEDENCE = [
  'user',
  'module',
  'household',
  'instance',
] as const satisfies readonly SettingScope[];

const UNIT_DEFAULT_KEYS = new Set<string>(UNIT_SYSTEM_SETTING_KEYS);

/**
 * Unit defaults stay on `InstanceSetting` and `InstanceModule`.
 * The settings service must not read or write them.
 */
export function isUnitDefaultKey(key: string): boolean {
  return UNIT_DEFAULT_KEYS.has(key);
}

/** `shopping` from `shopping.restockPantry`, or `core` from `core.theme`. */
export function settingKeyOwner(key: string): string {
  const dot = key.indexOf('.');
  if (dot <= 0 || dot === key.length - 1) {
    throw new Error(
      `Setting key "${key}" must look like "<moduleId>.<name>" or "core.<name>".`,
    );
  }
  return key.slice(0, dot);
}

/**
 * Names that must not be taken from a user value.
 * Shopping item visibility is not a setting. These keys are rejected or
 * skipped so a user row cannot grant a permission or hide a shopping item.
 */
export function isSecuritySettingKey(key: string): boolean {
  const dot = key.indexOf('.');
  const name = dot === -1 ? key : key.slice(dot + 1);
  return (
    name === 'visibility' ||
    name === 'permission' ||
    name === 'permissions' ||
    name.endsWith('Visibility') ||
    name.endsWith('Permission') ||
    name.endsWith('Permissions')
  );
}

/** True when `target` is the declared scope or a less specific scope. */
export function scopeIsWritable(
  declared: SettingScope,
  target: SettingScope,
): boolean {
  return scopeIndex(target) >= scopeIndex(declared);
}

function scopeIndex(scope: SettingScope): number {
  const index = SETTING_SCOPE_PRECEDENCE.indexOf(scope);
  if (index === -1) {
    throw new Error(`Unknown setting scope "${scope}".`);
  }
  return index;
}
