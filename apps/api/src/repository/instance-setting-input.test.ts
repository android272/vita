import { describe, expect, it } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import {
  InvalidInstanceSettingError,
  requireSettingKey,
  requireSettingValue,
  SETTING_KEY_MAX_LENGTH,
} from './instance-setting-input.js';

describe('requireSettingKey', () => {
  it('trims a key and keeps its case', () => {
    expect(requireSettingKey('  unitSystem  ')).toBe('unitSystem');
  });

  it('rejects an empty key, internal whitespace, and an oversized key', () => {
    expect(() => requireSettingKey('   ')).toThrow(InvalidInstanceSettingError);
    expect(() => requireSettingKey('unit system')).toThrow(/whitespace/);
    expect(() =>
      requireSettingKey('k'.repeat(SETTING_KEY_MAX_LENGTH + 1)),
    ).toThrow(/characters or fewer/);
  });
});

describe('requireSettingValue', () => {
  it('requires a JSON value and preserves null', () => {
    expect(requireSettingValue('metric')).toBe('metric');
    expect(requireSettingValue({ system: 'imperial' })).toEqual({
      system: 'imperial',
    });
    expect(requireSettingValue(null)).toBe(Prisma.JsonNull);
    expect(() => requireSettingValue(undefined)).toThrow(/value is required/);
  });
});
