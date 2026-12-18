import { describe, expect, it } from 'vitest';
import {
  HOUSEHOLD_NAME_MAX_LENGTH,
  InvalidHouseholdNameError,
  requireHouseholdName,
} from './household-name.js';

describe('requireHouseholdName', () => {
  it('trims a household name', () => {
    expect(requireHouseholdName('  Ada household  ')).toBe('Ada household');
  });

  it('rejects an empty, oversized, or control-character name', () => {
    expect(() => requireHouseholdName('   ')).toThrow(
      InvalidHouseholdNameError,
    );
    expect(() =>
      requireHouseholdName('A'.repeat(HOUSEHOLD_NAME_MAX_LENGTH + 1)),
    ).toThrow(/characters or fewer/);
    expect(() => requireHouseholdName('Ho\nme')).toThrow(/control characters/);
  });
});
