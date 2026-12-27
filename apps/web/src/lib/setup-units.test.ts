import { afterEach, describe, expect, it } from 'vitest';
import {
  browserLocale,
  guessedSetupUnitDefaults,
  regionGuessNote,
  savedUnitSummary,
  setupUnitPayload,
  sharedSetupDefault,
  withSetupDimension,
  withSetupPreset,
} from './setup-units';

const originalLanguage = navigator.language;

afterEach(() => {
  Object.defineProperty(navigator, 'language', {
    configurable: true,
    get: () => originalLanguage,
  });
});

describe('setup unit defaults', () => {
  it('guesses imperial for US, Liberia, and Myanmar locales', () => {
    expect(guessedSetupUnitDefaults('en-US')).toEqual({
      volume: 'IMPERIAL',
      weight: 'IMPERIAL',
      length: 'IMPERIAL',
    });
    expect(guessedSetupUnitDefaults('en-LR')).toEqual({
      volume: 'IMPERIAL',
      weight: 'IMPERIAL',
      length: 'IMPERIAL',
    });
    expect(guessedSetupUnitDefaults('my-MM')).toEqual({
      volume: 'IMPERIAL',
      weight: 'IMPERIAL',
      length: 'IMPERIAL',
    });
  });

  it('guesses metric for other regions and a missing locale', () => {
    expect(guessedSetupUnitDefaults('fr-FR')).toEqual({
      volume: 'METRIC',
      weight: 'METRIC',
      length: 'METRIC',
    });
    expect(guessedSetupUnitDefaults(undefined)).toEqual({
      volume: 'METRIC',
      weight: 'METRIC',
      length: 'METRIC',
    });
  });

  it('reads a trimmed browser locale and ignores a blank one', () => {
    Object.defineProperty(navigator, 'language', {
      configurable: true,
      get: () => '  en-US  ',
    });
    expect(browserLocale()).toBe('en-US');

    Object.defineProperty(navigator, 'language', {
      configurable: true,
      get: () => '   ',
    });
    expect(browserLocale()).toBeUndefined();
  });

  it('notes the region guess and customizes one dimension', () => {
    expect(regionGuessNote('en-US')).toBe(
      'These defaults were guessed from your region (en-US).',
    );
    expect(regionGuessNote(undefined)).toContain('No region was detected');

    const imperial = withSetupPreset('IMPERIAL');
    expect(sharedSetupDefault(imperial)).toBe('IMPERIAL');
    const mixed = withSetupDimension(imperial, 'volume', 'METRIC');
    expect(mixed).toEqual({
      volume: 'METRIC',
      weight: 'IMPERIAL',
      length: 'IMPERIAL',
    });
    expect(sharedSetupDefault(mixed)).toBeNull();
    expect(setupUnitPayload(mixed)).toEqual({
      unitDefaults: mixed,
    });
    expect(savedUnitSummary(mixed)).toBe(
      'Volume Metric, Weight Imperial, Length Imperial',
    );
  });
});
