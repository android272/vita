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
  it('accepts IMPERIAL and METRIC', () => {
    expect(parseInstanceUnitSystemUpdate({ unitSystem: 'IMPERIAL' })).toBe(
      'IMPERIAL',
    );
    expect(parseInstanceUnitSystemUpdate({ unitSystem: 'METRIC' })).toBe(
      'METRIC',
    );
  });

  it('rejects null, lowercase, and extra fields', () => {
    expect(() => parseInstanceUnitSystemUpdate({ unitSystem: null })).toThrow(
      InvalidUnitSystemBodyError,
    );
    expect(() =>
      parseInstanceUnitSystemUpdate({ unitSystem: 'imperial' }),
    ).toThrow(/IMPERIAL or METRIC/);
    expect(() =>
      parseInstanceUnitSystemUpdate({ unitSystem: 'METRIC', force: true }),
    ).toThrow(/must be \{ "unitSystem": "IMPERIAL" \}/);
    expect(() => parseInstanceUnitSystemUpdate(undefined)).toThrow(
      InvalidUnitSystemBodyError,
    );
    expect(() => parseInstanceUnitSystemUpdate([])).toThrow(
      InvalidUnitSystemBodyError,
    );
  });
});

describe('parseModuleUnitSystemUpdate', () => {
  it('accepts a system or null', () => {
    expect(parseModuleUnitSystemUpdate({ unitSystem: 'IMPERIAL' })).toBe(
      'IMPERIAL',
    );
    expect(parseModuleUnitSystemUpdate({ unitSystem: null })).toBeNull();
  });

  it('rejects a missing system and a lowercase name', () => {
    expect(() => parseModuleUnitSystemUpdate({})).toThrow(
      /or \{ "unitSystem": null \}/,
    );
    expect(() => parseModuleUnitSystemUpdate({ unitSystem: 'metric' })).toThrow(
      /IMPERIAL, METRIC, or null/,
    );
    expect(() =>
      parseModuleUnitSystemUpdate({ unitSystem: undefined }),
    ).toThrow(InvalidUnitSystemBodyError);
  });
});
