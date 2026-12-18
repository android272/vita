import { describe, expect, it } from 'vitest';
import {
  resolveActiveHousehold,
  type ActiveHouseholdCandidate,
} from './active-household.js';

const home: ActiveHouseholdCandidate = {
  householdId: 'home',
  role: 'MEMBER',
  household: { id: 'home', name: 'Home' },
};
const later: ActiveHouseholdCandidate = {
  householdId: 'later',
  role: 'ADMIN',
  household: { id: 'later', name: 'Later' },
};

describe('resolveActiveHousehold', () => {
  it('keeps the session household while the membership exists', () => {
    expect(resolveActiveHousehold([home, later], 'later')).toEqual({
      household: later.household,
      role: 'ADMIN',
    });
  });

  it('uses the earliest membership when the session has none or it is gone', () => {
    expect(resolveActiveHousehold([home, later], null)).toEqual({
      household: home.household,
      role: 'MEMBER',
    });
    expect(resolveActiveHousehold([home, later], 'missing')).toEqual({
      household: home.household,
      role: 'MEMBER',
    });
  });

  it('returns null when the user has no membership', () => {
    expect(resolveActiveHousehold([], 'home')).toBeNull();
  });
});
