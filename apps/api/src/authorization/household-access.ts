import { Injectable } from '@nestjs/common';
import {
  InvalidHouseholdIdError,
  requireHouseholdId,
} from '../repository/household-member-input.js';
import { HouseholdRepository } from '../repository/household.repository.js';
import {
  InvalidUserInputError,
  requireUserId,
} from '../repository/user-input.js';
import { UserRepository } from '../repository/user.repository.js';

/**
 * Active membership in one household.
 * The user account must be active and a `HouseholdMember` row must exist.
 * Instance role and household role are not consulted.
 */
export interface HouseholdAccess {
  isActiveMember(userId: string, householdId: string): Promise<boolean>;
}

export const HOUSEHOLD_ACCESS = Symbol('HOUSEHOLD_ACCESS');

@Injectable()
export class HouseholdMembershipAccess implements HouseholdAccess {
  constructor(
    private readonly users: UserRepository,
    private readonly households: HouseholdRepository,
  ) {}

  async isActiveMember(userId: string, householdId: string): Promise<boolean> {
    let memberUserId: string;
    let memberHouseholdId: string;
    try {
      memberUserId = requireUserId(userId);
      memberHouseholdId = requireHouseholdId(householdId);
    } catch (error: unknown) {
      if (
        error instanceof InvalidUserInputError ||
        error instanceof InvalidHouseholdIdError
      ) {
        return false;
      }
      throw error;
    }

    const user = await this.users.findById(memberUserId);
    if (user === null || !user.active) {
      return false;
    }
    const membership = await this.households.findMembership(
      memberUserId,
      memberHouseholdId,
    );
    return membership !== null;
  }
}
