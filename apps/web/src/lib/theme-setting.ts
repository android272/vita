import { isThemePreference, type ThemePreference } from '@vita/ui';

/**
 * User appearance setting from docs/UI.md.
 * Vita Core stores it as `core.theme`. There is no `appearance.theme` alias.
 */
export const THEME_SETTING_KEY = 'core.theme';

export function themeFromSetting(value: unknown): ThemePreference {
  if (typeof value === 'string' && isThemePreference(value)) {
    return value;
  }
  throw new Error('Theme setting core.theme must be system, light, or dark.');
}
