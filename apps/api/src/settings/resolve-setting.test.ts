import type { SettingsContract } from '@vita/contracts';
import { describe, expect, it } from 'vitest';
import { CORE_THEME_SETTING } from './core-settings.js';
import { resolveDeclaredSetting, userValueApplies } from './resolve-setting.js';

const RESTOCK: SettingsContract = {
  key: 'shopping.restockPantry',
  scope: 'household',
  type: 'boolean',
  default: true,
  description: 'Add bought shopping items to the pantry. On by default.',
  writePermission: 'shopping:write',
};

const VISIBILITY: SettingsContract = {
  key: 'shopping.visibility',
  scope: 'user',
  type: 'string',
  default: 'household',
  description: 'Not a real visibility override.',
  writePermission: 'shopping:write',
};

describe('resolveDeclaredSetting', () => {
  it('resolves user, then module, then household, then instance, then the default', () => {
    expect(resolveDeclaredSetting(CORE_THEME_SETTING, {})).toEqual({
      value: 'system',
      source: 'default',
    });
    expect(
      resolveDeclaredSetting(CORE_THEME_SETTING, { instance: 'dark' }),
    ).toEqual({ value: 'dark', source: 'instance' });
    expect(
      resolveDeclaredSetting(CORE_THEME_SETTING, {
        instance: 'dark',
        household: 'light',
      }),
    ).toEqual({ value: 'light', source: 'household' });
    expect(
      resolveDeclaredSetting(CORE_THEME_SETTING, {
        instance: 'dark',
        household: 'light',
        module: 'system',
      }),
    ).toEqual({ value: 'system', source: 'module' });
    expect(
      resolveDeclaredSetting(CORE_THEME_SETTING, {
        instance: 'dark',
        household: 'light',
        module: 'system',
        user: 'dark',
      }),
    ).toEqual({ value: 'dark', source: 'user' });
  });

  it('does not let a user value override shopping.restockPantry', () => {
    expect(userValueApplies(RESTOCK)).toBe(false);
    expect(
      resolveDeclaredSetting(RESTOCK, { user: false, module: false }),
    ).toEqual({ value: true, source: 'default' });
    expect(
      resolveDeclaredSetting(RESTOCK, {
        user: false,
        module: false,
        household: false,
        instance: true,
      }),
    ).toEqual({ value: false, source: 'household' });
  });

  it('does not let a user value grant a permission or change shopping visibility', () => {
    expect(userValueApplies(VISIBILITY)).toBe(false);
    expect(
      resolveDeclaredSetting(VISIBILITY, {
        user: 'private',
        instance: 'household',
      }),
    ).toEqual({ value: 'household', source: 'instance' });
    expect(resolveDeclaredSetting(VISIBILITY, { user: 'private' })).toEqual({
      value: 'household',
      source: 'default',
    });
  });

  it('rejects a stored value of the wrong type', () => {
    expect(() => resolveDeclaredSetting(RESTOCK, { household: 'yes' })).toThrow(
      /shopping\.restockPantry at household must be a boolean/,
    );
  });
});
