import { Injectable } from '@nestjs/common';
import type { UserModulePrivacyState } from '@vita/types';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireHouseholdId } from '../repository/household-member-input.js';
import { requireUserId } from '../repository/user-input.js';
import { parseModuleId } from '../registry/module-manifest.js';

/**
 * Per-user Locked and Hidden flags.
 * Reads and writes always include `userId`, so one member's row is not
 * another member's row. This does not read or write `InstanceModule.enabled`.
 * Phase 3 is when unlock and the private area use these flags.
 */
@Injectable()
export class UserModulePrivacyRepository {
  constructor(private readonly prisma: PrismaService) {}

  async read(
    userId: string,
    householdId: string,
    moduleId: string,
  ): Promise<UserModulePrivacyState> {
    const address = privacyAddress(userId, householdId, moduleId);
    const row = await this.prisma.userModulePrivacy.findUnique({
      where: {
        userId_householdId_moduleId: address,
      },
    });
    if (row === null) {
      return { ...address, locked: false, hidden: false };
    }
    return {
      userId: row.userId,
      householdId: row.householdId,
      moduleId: row.moduleId,
      locked: row.locked,
      hidden: row.hidden,
    };
  }

  async setLocked(
    userId: string,
    householdId: string,
    moduleId: string,
    locked: boolean,
  ): Promise<UserModulePrivacyState> {
    return this.setFlag(userId, householdId, moduleId, { locked });
  }

  async setHidden(
    userId: string,
    householdId: string,
    moduleId: string,
    hidden: boolean,
  ): Promise<UserModulePrivacyState> {
    return this.setFlag(userId, householdId, moduleId, { hidden });
  }

  private async setFlag(
    userId: string,
    householdId: string,
    moduleId: string,
    flag: { locked: boolean } | { hidden: boolean },
  ): Promise<UserModulePrivacyState> {
    const address = privacyAddress(userId, householdId, moduleId);
    const row = await this.prisma.userModulePrivacy.upsert({
      where: { userId_householdId_moduleId: address },
      create: {
        ...address,
        locked: 'locked' in flag ? flag.locked : false,
        hidden: 'hidden' in flag ? flag.hidden : false,
      },
      update: flag,
    });
    return {
      userId: row.userId,
      householdId: row.householdId,
      moduleId: row.moduleId,
      locked: row.locked,
      hidden: row.hidden,
    };
  }
}

function privacyAddress(
  userId: string,
  householdId: string,
  moduleId: string,
): { userId: string; householdId: string; moduleId: string } {
  return {
    userId: requireUserId(userId),
    householdId: requireHouseholdId(householdId),
    moduleId: parseModuleId(moduleId),
  };
}
