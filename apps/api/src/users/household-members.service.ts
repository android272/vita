import { Injectable } from '@nestjs/common';
import type {
  HouseholdMemberListResponse,
  HouseholdMemberSummary,
} from '@vita/types';
import { isHouseholdRole } from '@vita/types';
import { HouseholdRepository } from '../repository/household.repository.js';
import { UserRepository } from '../repository/user.repository.js';

/**
 * Active members of one household.
 * Any signed-in member of that household may read the list. Instance admin
 * user management stays on `GET /users`.
 */
@Injectable()
export class HouseholdMembersService {
  constructor(
    private readonly households: HouseholdRepository,
    private readonly users: UserRepository,
  ) {}

  async list(householdId: string): Promise<HouseholdMemberListResponse> {
    const memberships = await this.households.listMembers(householdId);
    const members: HouseholdMemberSummary[] = [];
    for (const membership of memberships) {
      const user = await this.users.findById(membership.userId);
      if (user === null || !user.active) {
        continue;
      }
      if (!isHouseholdRole(membership.role)) {
        throw new Error(
          `Membership ${membership.id} has an unknown household role "${membership.role}".`,
        );
      }
      members.push({
        id: user.id,
        displayName: user.displayName,
        role: membership.role,
      });
      // Roster rows stay limited to id, display name, and household role.
      // Emails, credentials, food-log notes, and private record titles are
      // not household-member fields.
    }
    members.sort((left, right) =>
      left.displayName.localeCompare(right.displayName),
    );
    return { members };
  }
}
