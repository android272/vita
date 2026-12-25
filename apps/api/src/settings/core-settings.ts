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

/**
 * Hide the access-history UI. Display preference only.
 * Logging continues while this is true. There is no setting that disables audit.
 */
export const HIDE_ACCESS_HISTORY_KEY = 'core.hideAccessHistory';

export const CORE_HIDE_ACCESS_HISTORY_SETTING: SettingsContract = {
  key: HIDE_ACCESS_HISTORY_KEY,
  scope: 'user',
  type: 'boolean',
  default: false,
  description:
    'Hide the access-history interface. Recording continues while hidden.',
  writePermission: 'core:write',
};

/** Comma-separated module ids the person pinned. Empty means none. */
export const PINNED_MODULES_KEY = 'core.pinnedModules';

/** Comma-separated module ids opened recently. Empty means none. */
export const RECENT_MODULES_KEY = 'core.recentModules';

/** Comma-separated module ids whose workspaces are open. Empty means none. */
export const OPEN_WORKSPACES_KEY = 'core.openWorkspaces';

const MODULE_ID_LIST = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const MAX_MODULE_IDS = 40;

export const CORE_PINNED_MODULES_SETTING: SettingsContract = {
  key: PINNED_MODULES_KEY,
  scope: 'user',
  type: 'string',
  default: '',
  description: 'Module ids pinned in the sidebar, separated by commas.',
  writePermission: 'core:write',
};

export const CORE_RECENT_MODULES_SETTING: SettingsContract = {
  key: RECENT_MODULES_KEY,
  scope: 'user',
  type: 'string',
  default: '',
  description: 'Module ids opened recently, separated by commas.',
  writePermission: 'core:write',
};

export const CORE_OPEN_WORKSPACES_SETTING: SettingsContract = {
  key: OPEN_WORKSPACES_KEY,
  scope: 'user',
  type: 'string',
  default: '',
  description: 'Module ids with an open workspace, separated by commas.',
  writePermission: 'core:write',
};

/** Vita Core setting declarations. Module manifests are added beside these. */
export const CORE_SETTINGS: readonly SettingsContract[] = [
  CORE_THEME_SETTING,
  CORE_HIDE_ACCESS_HISTORY_SETTING,
  CORE_PINNED_MODULES_SETTING,
  CORE_RECENT_MODULES_SETTING,
  CORE_OPEN_WORKSPACES_SETTING,
];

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

export function assertModuleIdList(key: string, value: JsonValue): void {
  if (typeof value !== 'string') {
    throw new InvalidSettingValueError(key, 'Module list must be a string.');
  }
  if (value.length > 2000) {
    throw new InvalidSettingValueError(key, 'Module list is too long.');
  }
  if (value.trim() === '') {
    return;
  }
  const ids = value.split(',');
  if (ids.length > MAX_MODULE_IDS) {
    throw new InvalidSettingValueError(
      key,
      `Module list cannot contain more than ${MAX_MODULE_IDS} ids.`,
    );
  }
  const seen = new Set<string>();
  for (const id of ids) {
    if (!MODULE_ID_LIST.test(id) || seen.has(id)) {
      throw new InvalidSettingValueError(
        key,
        'Module list must be unique lowercase kebab-case ids separated by commas.',
      );
    }
    seen.add(id);
  }
}

export function isThemeValue(value: string): value is ThemeValue {
  return (THEME_VALUES as readonly string[]).includes(value);
}
