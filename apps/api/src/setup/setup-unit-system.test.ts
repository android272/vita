import { describe, expect, it } from 'vitest';
import { parseSetupBody } from './setup-body.js';
import { resolveSetupUnitSystem } from './setup-unit-system.js';

const base = {
  displayName: 'Ada',
  householdName: 'Home',
  username: 'ada',
};

describe('setup unit system', () => {
  it('guesses imperial for US, Liberia, and Myanmar', () => {
    for (const locale of ['en-US', 'US', 'en_LR', 'LR', 'my-MM', 'MM']) {
      const body = parseSetupBody({ ...base, locale });
      expect(resolveSetupUnitSystem(body), locale).toBe('IMPERIAL');
    }
  });

  it('guesses metric for other locales and when the locale is missing', () => {
    expect(resolveSetupUnitSystem(parseSetupBody(base))).toBe('METRIC');
    for (const locale of ['fr-FR', 'en-GB', 'en', 'not a locale', '']) {
      expect(
        resolveSetupUnitSystem(parseSetupBody({ ...base, locale })),
        locale,
      ).toBe('METRIC');
    }
    expect(
      resolveSetupUnitSystem(parseSetupBody({ ...base, locale: null })),
    ).toBe('METRIC');
  });

  it('keeps an explicit unit system ahead of the locale', () => {
    expect(
      resolveSetupUnitSystem(
        parseSetupBody({ ...base, locale: 'fr-FR', unitSystem: 'IMPERIAL' }),
      ),
    ).toBe('IMPERIAL');
    expect(
      resolveSetupUnitSystem(
        parseSetupBody({ ...base, locale: 'en-US', unitSystem: 'METRIC' }),
      ),
    ).toBe('METRIC');
  });

  it('rejects an invalid unit system and a non-string locale', () => {
    expect(() => parseSetupBody({ ...base, unitSystem: 'imperial' })).toThrow(
      /IMPERIAL or METRIC/,
    );
    expect(() => parseSetupBody({ ...base, unitSystem: null })).toThrow(
      /IMPERIAL or METRIC/,
    );
    expect(() => parseSetupBody({ ...base, locale: 1 })).toThrow(
      /Locale must be a string/,
    );
  });
});
