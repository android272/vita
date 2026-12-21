import { describe, expect, it } from 'vitest';
import type { HouseholdRepository } from '../repository/household.repository.js';
import type { UserRepository } from '../repository/user.repository.js';
import { HouseholdMembershipAccess } from './household-access.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const HOUSEHOLD_ID = '22222222-2222-4222-8222-222222222222';

describe('HouseholdMembershipAccess', () => {
  it('allows an active account with a membership, whatever the household role is', async () => {
    const access = membershipAccess({ active: true, member: true });
    await expect(access.isActiveMember(USER_ID, HOUSEHOLD_ID)).resolves.toBe(
      true,
    );
  });

  it('denies a deactivated account that still has a membership', async () => {
    const access = membershipAccess({ active: false, member: true });
    await expect(access.isActiveMember(USER_ID, HOUSEHOLD_ID)).resolves.toBe(
      false,
    );
  });

  it('denies an active account that is not a member of that household', async () => {
    const access = membershipAccess({ active: true, member: false });
    await expect(access.isActiveMember(USER_ID, HOUSEHOLD_ID)).resolves.toBe(
      false,
    );
  });

  it('denies an unknown user', async () => {
    const access = membershipAccess({ active: true, member: true, user: null });
    await expect(access.isActiveMember(USER_ID, HOUSEHOLD_ID)).resolves.toBe(
      false,
    );
  });

  it('denies an id that is not a UUID without querying', async () => {
    let queries = 0;
    const access = membershipAccess({
      active: true,
      member: true,
      onQuery: () => {
        queries += 1;
      },
    });
    await expect(access.isActiveMember('user-1', HOUSEHOLD_ID)).resolves.toBe(
      false,
    );
    await expect(access.isActiveMember(USER_ID, 'household-1')).resolves.toBe(
      false,
    );
    expect(queries).toBe(0);
  });

  it('propagates a repository failure', async () => {
    const access = membershipAccess({
      active: true,
      member: true,
      findById: () => Promise.reject(new Error('database unavailable')),
    });
    await expect(access.isActiveMember(USER_ID, HOUSEHOLD_ID)).rejects.toThrow(
      'database unavailable',
    );
  });
});

function membershipAccess(options: {
  active: boolean;
  member: boolean;
  user?: { active: boolean } | null;
  onQuery?: () => void;
  findById?: (id: string) => Promise<{ active: boolean } | null>;
}): HouseholdMembershipAccess {
  const users = {
    async findById(id: string): Promise<{ active: boolean } | null> {
      options.onQuery?.();
      if (options.findById !== undefined) {
        return options.findById(id);
      }
      if (options.user === null) {
        return null;
      }
      return { active: options.active };
    },
  };
  const households = {
    async findMembership(): Promise<{ id: string } | null> {
      options.onQuery?.();
      return options.member ? { id: 'membership-1' } : null;
    },
  };
  return new HouseholdMembershipAccess(
    users as unknown as UserRepository,
    households as unknown as HouseholdRepository,
  );
}
