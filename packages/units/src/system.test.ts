import { describe, expect, it } from 'vitest';
import { InvalidUnitSystemError } from './errors.js';
import {
  guessUnitSystem,
  guessUnitSystemDefaults,
  regionFromLocale,
  resolveUnitSystem,
  resolveUnitSystemForDimension,
  resolveUnitSystems,
  settingDimensionFor,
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

describe('guessUnitSystemDefaults', () => {
  it('guesses the same system for volume, weight, and length', () => {
    expect(guessUnitSystemDefaults('en-US')).toEqual({
      volume: 'IMPERIAL',
      weight: 'IMPERIAL',
      length: 'IMPERIAL',
    });
    expect(guessUnitSystemDefaults('LR')).toEqual({
      volume: 'IMPERIAL',
      weight: 'IMPERIAL',
      length: 'IMPERIAL',
    });
    expect(guessUnitSystemDefaults('my-MM')).toEqual({
      volume: 'IMPERIAL',
      weight: 'IMPERIAL',
      length: 'IMPERIAL',
    });
    expect(guessUnitSystemDefaults('fr-FR')).toEqual({
      volume: 'METRIC',
      weight: 'METRIC',
      length: 'METRIC',
    });
    expect(guessUnitSystemDefaults(null)).toEqual({
      volume: 'METRIC',
      weight: 'METRIC',
      length: 'METRIC',
    });
    expect(guessUnitSystemDefaults('en')).toEqual(
      guessUnitSystemDefaults(undefined),
    );
  });
});

describe('resolveUnitSystemForDimension', () => {
  const hybrid = {
    volume: 'IMPERIAL',
    weight: 'METRIC',
    length: 'IMPERIAL',
  } as const;

  it('uses the recipe or item override, then the module, then that dimension default', () => {
    expect(
      resolveUnitSystemForDimension('weight', {
        recipeOverride: 'IMPERIAL',
        moduleOverride: { weight: 'METRIC' },
        instanceDefault: hybrid,
      }),
    ).toBe('IMPERIAL');
    expect(
      resolveUnitSystemForDimension('weight', {
        recipeOverride: { volume: 'IMPERIAL', weight: null },
        moduleOverride: { weight: 'IMPERIAL', volume: 'METRIC' },
        instanceDefault: hybrid,
      }),
    ).toBe('IMPERIAL');
    expect(
      resolveUnitSystemForDimension('volume', {
        recipeOverride: null,
        moduleOverride: { volume: null, weight: 'METRIC' },
        instanceDefault: hybrid,
      }),
    ).toBe('IMPERIAL');
    expect(
      resolveUnitSystemForDimension('length', {
        moduleOverride: { length: 'METRIC' },
        instanceDefault: hybrid,
      }),
    ).toBe('METRIC');
    expect(
      resolveUnitSystemForDimension('weight', {
        instanceDefault: hybrid,
      }),
    ).toBe('METRIC');
  });

  it('lets one system at a level apply to every dimension', () => {
    expect(
      resolveUnitSystems({
        recipeOverride: null,
        moduleOverride: 'IMPERIAL',
        instanceDefault: 'METRIC',
      }),
    ).toEqual({
      volume: 'IMPERIAL',
      weight: 'IMPERIAL',
      length: 'IMPERIAL',
    });
    expect(
      resolveUnitSystems({
        instanceDefault: 'IMPERIAL',
      }),
    ).toEqual({
      volume: 'IMPERIAL',
      weight: 'IMPERIAL',
      length: 'IMPERIAL',
    });
  });

  it('resolves a hybrid household one dimension at a time', () => {
    expect(
      resolveUnitSystems({
        recipeOverride: { volume: 'METRIC' },
        moduleOverride: { length: 'METRIC', weight: null },
        instanceDefault: hybrid,
      }),
    ).toEqual({
      volume: 'METRIC',
      weight: 'METRIC',
      length: 'METRIC',
    });
  });

  it('rejects an invalid override instead of skipping it', () => {
    expect(() =>
      resolveUnitSystemForDimension('volume', {
        recipeOverride: { volume: 'imperial' as UnitSystem },
        moduleOverride: 'METRIC',
        instanceDefault: hybrid,
      }),
    ).toThrow(InvalidUnitSystemError);
    expect(() =>
      resolveUnitSystemForDimension('volume', {
        recipeOverride: 'METRIC',
        moduleOverride: { weight: 'nope' as UnitSystem },
        instanceDefault: hybrid,
      }),
    ).toThrow(InvalidUnitSystemError);
    expect(() =>
      resolveUnitSystemForDimension('length', {
        instanceDefault: {
          volume: 'METRIC',
          weight: 'METRIC',
          length: 'imperial' as UnitSystem,
        },
      }),
    ).toThrow(InvalidUnitSystemError);
    expect(() =>
      resolveUnitSystemForDimension('weight', {
        instanceDefault: {
          volume: 'IMPERIAL',
          weight: 'METRIC',
        } as never,
      }),
    ).toThrow(/undefined/);
    expect(() =>
      resolveUnitSystemForDimension('mass' as 'weight', {
        instanceDefault: 'METRIC',
      }),
    ).toThrow(/volume, weight, or length/);
    expect(() =>
      resolveUnitSystemForDimension('volume', {
        moduleOverride: { mass: 'METRIC' } as never,
        instanceDefault: 'METRIC',
      }),
    ).toThrow(/volume, weight, or length/);
  });
});

describe('settingDimensionFor', () => {
  it('maps mass to weight and leaves counts without a system', () => {
    expect(settingDimensionFor('volume')).toBe('volume');
    expect(settingDimensionFor('mass')).toBe('weight');
    expect(settingDimensionFor('length')).toBe('length');
    expect(settingDimensionFor('count')).toBeNull();
  });
});
