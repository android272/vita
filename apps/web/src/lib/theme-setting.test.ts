import { describe, expect, it } from 'vitest';
import { THEME_SETTING_KEY, themeFromSetting } from './theme-setting';

describe('themeFromSetting', () => {
  it('accepts the three Core theme values', () => {
    expect(THEME_SETTING_KEY).toBe('core.theme');
    expect(themeFromSetting('system')).toBe('system');
    expect(themeFromSetting('light')).toBe('light');
    expect(themeFromSetting('dark')).toBe('dark');
  });

  it('rejects any other value instead of guessing', () => {
    expect(() => themeFromSetting('appearance.theme')).toThrow(
      /core\.theme must be system, light, or dark/,
    );
    expect(() => themeFromSetting('blue')).toThrow(/core\.theme/);
    expect(() => themeFromSetting(null)).toThrow(/core\.theme/);
  });
});
