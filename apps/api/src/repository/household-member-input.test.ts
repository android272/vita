import { describe, expect, it } from 'vitest';
import {
  InvalidHouseholdIdError,
  InvalidHouseholdRoleError,
  requireHouseholdId,
  requireHouseholdRole,
} from './household-member-input.js';

describe('household membership input', () => {
  it('accepts a household role and a household id', () => {
    expect(requireHouseholdRole('ADMIN')).toBe('ADMIN');
    expect(requireHouseholdRole('MEMBER')).toBe('MEMBER');
    expect(requireHouseholdId(' 00000000-0000-4000-8000-000000000001 ')).toBe(
      '00000000-0000-4000-8000-000000000001',
    );
  });

  it('rejects a bad household role or id', () => {
    expect(() => requireHouseholdRole('admin' as 'ADMIN')).toThrow(
      InvalidHouseholdRoleError,
    );
    expect(() => requireHouseholdId('home')).toThrow(InvalidHouseholdIdError);
  });
});
