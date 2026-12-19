import { UNIT_SYSTEMS as typeSystems } from '@vita/types';
import { UNIT_SYSTEMS as unitSystems } from '@vita/units';
import { describe, expect, it } from 'vitest';
import {
  InvalidUnitSystemBodyError,
  parseInstanceUnitSystemUpdate,
  parseModuleUnitSystemUpdate,
} from './parse-unit-system.js';

describe('unit system values', () => {
  it('matches @vita/units and @vita/types', () => {
    expect([...typeSystems]).toEqual([...unitSystems]);
  });
});

describe('parseInstanceUnitSystemUpdate', () => {
  it('accepts a preset and per-dimension values', () => {
    expect(parseInstanceUnitSystemUpdate({ unitSystem: 'IMPERIAL' })).toEqual({
      unitSystem: 'IMPERIAL',
    });
    expect(parseInstanceUnitSystemUpdate({ unitSystem: 'METRIC' })).toEqual({
      unitSystem: 'METRIC',
    });
    expect(
      parseInstanceUnitSystemUpdate({
        unitSystem: 'IMPERIAL',
        weightUnitSystem: 'METRIC',
      }),
    ).toEqual({
      unitSystem: 'IMPERIAL',
      weightUnitSystem: 'METRIC',
    });
    expect(
      parseInstanceUnitSystemUpdate({
        unitDefaults: {
          volume: 'METRIC',
          weight: 'IMPERIAL',
          length: 'METRIC',
        },
      }),
    ).toEqual({
      volumeUnitSystem: 'METRIC',
      weightUnitSystem: 'IMPERIAL',
      lengthUnitSystem: 'METRIC',
    });
  });

  it('rejects null, lowercase, conflicts, and extra fields', () => {
    expect(() => parseInstanceUnitSystemUpdate({ unitSystem: null })).toThrow(
      InvalidUnitSystemBodyError,
    );
    expect(() =>
      parseInstanceUnitSystemUpdate({ unitSystem: 'imperial' }),
    ).toThrow(/IMPERIAL or METRIC/);
    expect(() =>
      parseInstanceUnitSystemUpdate({ volumeUnitSystem: 'metric' }),
    ).toThrow(/IMPERIAL or METRIC/);
    expect(() =>
      parseInstanceUnitSystemUpdate({ unitSystem: 'METRIC', force: true }),
    ).toThrow(/Unknown field "force"/);
    expect(() => parseInstanceUnitSystemUpdate({})).toThrow(
      InvalidUnitSystemBodyError,
    );
    expect(() => parseInstanceUnitSystemUpdate(undefined)).toThrow(
      InvalidUnitSystemBodyError,
    );
    expect(() => parseInstanceUnitSystemUpdate([])).toThrow(
      InvalidUnitSystemBodyError,
    );
    expect(() =>
      parseInstanceUnitSystemUpdate({
        volumeUnitSystem: 'METRIC',
        unitDefaults: { volume: 'IMPERIAL' },
      }),
    ).toThrow(/must be the same unit system/);
    expect(() =>
      parseInstanceUnitSystemUpdate({ unitDefaults: { mass: 'METRIC' } }),
    ).toThrow(/volume, weight, or length/);
  });
});

describe('parseModuleUnitSystemUpdate', () => {
  it('accepts a preset, one dimension, or null', () => {
    expect(parseModuleUnitSystemUpdate({ unitSystem: 'IMPERIAL' })).toEqual({
      unitSystem: 'IMPERIAL',
    });
    expect(parseModuleUnitSystemUpdate({ unitSystem: null })).toEqual({
      unitSystem: null,
    });
    expect(
      parseModuleUnitSystemUpdate({
        volumeUnitSystem: null,
        lengthUnitSystem: 'IMPERIAL',
      }),
    ).toEqual({
      volumeUnitSystem: null,
      lengthUnitSystem: 'IMPERIAL',
    });
    expect(
      parseModuleUnitSystemUpdate({
        unitDefaults: { weight: null, length: 'METRIC' },
      }),
    ).toEqual({
      weightUnitSystem: null,
      lengthUnitSystem: 'METRIC',
    });
  });

  it('rejects a missing system and a lowercase name', () => {
    expect(() => parseModuleUnitSystemUpdate({})).toThrow(
      /volumeUnitSystem, weightUnitSystem, lengthUnitSystem, or unitDefaults/,
    );
    expect(() => parseModuleUnitSystemUpdate({ unitSystem: 'metric' })).toThrow(
      /IMPERIAL, METRIC, or null/,
    );
    expect(() =>
      parseModuleUnitSystemUpdate({ lengthUnitSystem: 'imperial' }),
    ).toThrow(/IMPERIAL, METRIC, or null/);
    expect(() =>
      parseModuleUnitSystemUpdate({ unitSystem: undefined }),
    ).toThrow(InvalidUnitSystemBodyError);
  });
});
