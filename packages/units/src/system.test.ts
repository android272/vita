import { describe, expect, it } from 'vitest';
import { InvalidUnitSystemError } from './errors.js';
import {
  guessUnitSystem,
  regionFromLocale,
  resolveUnitSystem,
  type UnitSystemResolution,
} from './system.js';
import type { UnitSystem } from './units.js';

describe('guessUnitSystem', () => {
  it('uses imperial for the US, Liberia, and Myanmar', () => {
    const imperial = [
      'en-US',
      'en-us',
      'EN-US',
      'en_US',
      'en_us',
      ' US ',
      'us',
      'US',
      'en-LR',
      'lr',
      'LR',
      'my-MM',
      'my-mm',
      'MM',
      'en-Latn-US',
      'en-US-u-ca-gregory',
    ];
    for (const locale of imperial) {
      expect(guessUnitSystem(locale), locale).toBe('IMPERIAL');
    }
  });

  it('uses metric for other regions and for a missing or unparseable locale', () => {
    const metric = [
      'en-GB',
      'en-gb',
      'fr-FR',
      'de',
      'en',
      'zh-Hans-CN',
      'zh_Hans_CN',
      'es-419',
      'ja-JP',
      'C',
      'posix',
      'not a locale',
      'en-USA',
      'USA',
      'U_S',
      '',
      '   ',
      null,
      undefined,
    ];
    for (const locale of metric) {
      expect(guessUnitSystem(locale), String(locale)).toBe('METRIC');
    }
  });

  it('does not treat a non-string as a region', () => {
    expect(guessUnitSystem(1 as unknown as string)).toBe('METRIC');
    expect(regionFromLocale('en')).toBeNull();
    expect(regionFromLocale('my-MM')).toBe('MM');
  });
});

describe('resolveUnitSystem', () => {
  it('uses the recipe override, then the module override, then the instance default', () => {
    expect(
      resolveUnitSystem({
        recipeOverride: 'IMPERIAL',
        moduleOverride: 'METRIC',
        instanceDefault: 'METRIC',
      }),
    ).toBe('IMPERIAL');
    expect(
      resolveUnitSystem({
        recipeOverride: null,
        moduleOverride: 'IMPERIAL',
        instanceDefault: 'METRIC',
      }),
    ).toBe('IMPERIAL');
    expect(
      resolveUnitSystem({
        recipeOverride: undefined,
        moduleOverride: undefined,
        instanceDefault: 'METRIC',
      }),
    ).toBe('METRIC');
    expect(
      resolveUnitSystem({
        moduleOverride: null,
        instanceDefault: 'IMPERIAL',
      }),
    ).toBe('IMPERIAL');
  });

  it('treats a missing recipe and module as unset', () => {
    const sources: UnitSystemResolution = { instanceDefault: 'METRIC' };
    expect(resolveUnitSystem(sources)).toBe('METRIC');
  });

  it('rejects an invalid override instead of skipping it', () => {
    expect(() =>
      resolveUnitSystem({
        recipeOverride: 'imperial' as UnitSystem,
        moduleOverride: 'METRIC',
        instanceDefault: 'METRIC',
      }),
    ).toThrow(InvalidUnitSystemError);
    expect(() =>
      resolveUnitSystem({
        recipeOverride: 'IMPERIAL',
        moduleOverride: 'metric' as UnitSystem,
        instanceDefault: 'METRIC',
      }),
    ).toThrow(/IMPERIAL or METRIC/);
    expect(() =>
      resolveUnitSystem({
        recipeOverride: null,
        moduleOverride: '' as UnitSystem,
        instanceDefault: 'IMPERIAL',
      }),
    ).toThrow(InvalidUnitSystemError);
  });

  it('rejects a missing or invalid instance default when nothing overrides it', () => {
    expect(() =>
      resolveUnitSystem({
        recipeOverride: null,
        moduleOverride: null,
        instanceDefault: 'imperial' as UnitSystem,
      }),
    ).toThrow(InvalidUnitSystemError);
    expect(() =>
      resolveUnitSystem({
        instanceDefault: null as unknown as UnitSystem,
      }),
    ).toThrow(/null/);
    expect(() =>
      resolveUnitSystem({
        instanceDefault: undefined as unknown as UnitSystem,
      }),
    ).toThrow(InvalidUnitSystemError);
  });

  it('still checks a shadowed override', () => {
    expect(() =>
      resolveUnitSystem({
        recipeOverride: 'METRIC',
        moduleOverride: 1 as unknown as UnitSystem,
        instanceDefault: 'IMPERIAL',
      }),
    ).toThrow(InvalidUnitSystemError);
  });
});
