import {
  Controller,
  Get,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { HouseholdMemberListResponse } from '@vita/types';
import { AuthGuard } from '../auth/auth.guard.js';
import type { AuthenticatedUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.js';
import { HouseholdMembersService } from './household-members.service.js';

/**
 * Household roster for signed-in members.
 * The household comes from the session. This is not instance user admin.
 */
@Controller('household')
@UseGuards(AuthGuard)
export class HouseholdMembersController {
  constructor(private readonly members: HouseholdMembersService) {}

  @Get('members')
  async list(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<HouseholdMemberListResponse> {
    const householdId = user.activeHousehold?.id;
    if (householdId === undefined || householdId.trim() === '') {
      throw new UnauthorizedException(
        'An active household is required to list members.',
      );
    }
    return this.members.list(householdId);
  }
}
