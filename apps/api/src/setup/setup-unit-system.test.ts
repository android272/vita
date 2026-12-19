import { describe, expect, it } from 'vitest';
import { parseSetupBody } from './setup-body.js';
import {
  resolveSetupUnitDefaults,
  resolveSetupUnitSystem,
} from './setup-unit-system.js';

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

  it('guesses every dimension and lets one dimension override the preset', () => {
    expect(resolveSetupUnitDefaults(parseSetupBody(base))).toEqual({
      volume: 'METRIC',
      weight: 'METRIC',
      length: 'METRIC',
    });
    expect(
      resolveSetupUnitDefaults(parseSetupBody({ ...base, locale: 'en-US' })),
    ).toEqual({
      volume: 'IMPERIAL',
      weight: 'IMPERIAL',
      length: 'IMPERIAL',
    });
    expect(
      resolveSetupUnitDefaults(
        parseSetupBody({
          ...base,
          locale: 'en-US',
          unitSystem: 'IMPERIAL',
          weightUnitSystem: 'METRIC',
        }),
      ),
    ).toEqual({
      volume: 'IMPERIAL',
      weight: 'METRIC',
      length: 'IMPERIAL',
    });
    expect(
      resolveSetupUnitDefaults(
        parseSetupBody({
          ...base,
          locale: 'fr-FR',
          unitDefaults: { length: 'IMPERIAL', volume: 'METRIC' },
        }),
      ),
    ).toEqual({
      volume: 'METRIC',
      weight: 'METRIC',
      length: 'IMPERIAL',
    });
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
    expect(() => parseSetupBody({ ...base, lengthUnitSystem: 'feet' })).toThrow(
      /IMPERIAL or METRIC/,
    );
    expect(() =>
      parseSetupBody({
        ...base,
        weightUnitSystem: 'METRIC',
        unitDefaults: { weight: 'IMPERIAL' },
      }),
    ).toThrow(/must be the same unit system/);
  });
});
