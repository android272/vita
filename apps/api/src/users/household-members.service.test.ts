import { describe, expect, it, vi } from 'vitest';
import { HouseholdMembersService } from './household-members.service.js';

const HOUSE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ADA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BEA = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const INACTIVE = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

describe('HouseholdMembersService', () => {
  it('lists active household members by display name and omits inactive accounts', async () => {
    const households = {
      listMembers: vi.fn(async () => [
        {
          id: 'm-bea',
          userId: BEA,
          householdId: HOUSE,
          role: 'MEMBER',
        },
        {
          id: 'm-ada',
          userId: ADA,
          householdId: HOUSE,
          role: 'ADMIN',
        },
        {
          id: 'm-old',
          userId: INACTIVE,
          householdId: HOUSE,
          role: 'MEMBER',
        },
      ]),
    };
    const users = {
      findById: vi.fn(async (id: string) => {
        if (id === ADA) {
          return { id: ADA, displayName: 'Ada', active: true };
        }
        if (id === BEA) {
          return { id: BEA, displayName: 'Bea', active: true };
        }
        if (id === INACTIVE) {
          return { id: INACTIVE, displayName: 'Old', active: false };
        }
        return null;
      }),
    };
    const service = new HouseholdMembersService(
      households as never,
      users as never,
    );

    await expect(service.list(HOUSE)).resolves.toEqual({
      members: [
        { id: ADA, displayName: 'Ada', role: 'ADMIN' },
        { id: BEA, displayName: 'Bea', role: 'MEMBER' },
      ],
    });
  });
});
