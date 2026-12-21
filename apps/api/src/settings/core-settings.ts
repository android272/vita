import type { JsonValue, SettingsContract } from '@vita/contracts';
import { CORE_SETTING_OWNER } from './setting-key.js';
import { InvalidSettingValueError } from './setting-errors.js';
import { settingValueMatches } from './setting-value.js';

/**
 * Appearance theme from docs/UI.md, stored as `core.theme`.
 * There is no second theme store. The screen that edits it is later work.
 */
export const THEME_SETTING_KEY = 'core.theme';

export const THEME_VALUES = ['system', 'light', 'dark'] as const;

export type ThemeValue = (typeof THEME_VALUES)[number];

export const CORE_THEME_SETTING: SettingsContract = {
  key: THEME_SETTING_KEY,
  scope: 'user',
  type: 'string',
  default: 'system',
  description: 'Appearance theme: system, light, or dark.',
  writePermission: 'core:write',
};

/** Vita Core setting declarations. Module manifests are added beside these. */
export const CORE_SETTINGS: readonly SettingsContract[] = [CORE_THEME_SETTING];

export function coreSettingPermissions(): readonly string[] {
  return [...new Set(CORE_SETTINGS.map((setting) => setting.writePermission))];
}

export function assertCoreSettings(): void {
  const keys = new Set<string>();
  for (const setting of CORE_SETTINGS) {
    if (keys.has(setting.key)) {
      throw new Error(
        `Core setting ${setting.key} is declared more than once.`,
      );
    }
    keys.add(setting.key);
    if (!setting.key.startsWith(`${CORE_SETTING_OWNER}.`)) {
      throw new Error(
        `Core setting ${setting.key} must start with "${CORE_SETTING_OWNER}.".`,
      );
    }
    if (!settingValueMatches(setting.default, setting.type)) {
      throw new Error(
        `Core setting ${setting.key} default does not match type ${setting.type}.`,
      );
    }
  }
}

assertCoreSettings();

export function assertThemeValue(value: JsonValue): void {
  if (typeof value !== 'string' || !isThemeValue(value)) {
    throw new InvalidSettingValueError(
      THEME_SETTING_KEY,
      'Theme must be system, light, or dark.',
    );
  }
}

export function isThemeValue(value: string): value is ThemeValue {
  return (THEME_VALUES as readonly string[]).includes(value);
}
