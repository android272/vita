import { Injectable, Optional } from '@nestjs/common';
import type { HouseholdRecordVisibility } from '@vita/contracts';
import { AuditService } from '../audit/audit.service.js';
import { userActor } from '../audit/audit-types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { whereNotDeleted } from '../repository/where-active.js';
import {
  AuthorizationChangeError,
  HOUSEHOLD_ADMIN_PRIVACY_DENIED,
  PRIVACY_CONTROLLER_DENIED,
} from './authorization-errors.js';

export interface SetRecordPrivacyInput {
  actorUserId: string;
  householdId: string;
  householdRole: 'ADMIN' | 'MEMBER';
  moduleId: string;
  resourceType: string;
  resourceId: string;
  createdById: string;
  visibility: HouseholdRecordVisibility;
  selectedUserIds?: readonly string[];
  privacyControllerUserId?: string;
}

@Injectable()
export class PrivacyControllerService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  /**
   * Designate the privacy controller. Initial controller is the creator
   * unless an existing controller designates someone else.
   */
  async ensureController(input: {
    householdId: string;
    moduleId: string;
    resourceType: string;
    resourceId: string;
    createdById: string;
  }): Promise<{ privacyControllerUserId: string }> {
    const existing = await this.find(input);
    if (existing !== null) {
      return { privacyControllerUserId: existing.privacyControllerUserId };
    }
    const created = await this.prisma.recordPrivacyController.create({
      data: {
        householdId: input.householdId,
        moduleId: input.moduleId,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        privacyControllerUserId: input.createdById,
        visibility: 'HOUSEHOLD',
        createdById: input.createdById,
        updatedById: input.createdById,
      },
    });
    return { privacyControllerUserId: created.privacyControllerUserId };
  }

  async changeVisibility(input: SetRecordPrivacyInput): Promise<void> {
    const current =
      (await this.find(input)) ??
      (await this.prisma.recordPrivacyController.create({
        data: {
          householdId: input.householdId,
          moduleId: input.moduleId,
          resourceType: input.resourceType,
          resourceId: input.resourceId,
          privacyControllerUserId:
            input.privacyControllerUserId ?? input.createdById,
          visibility: 'HOUSEHOLD',
          createdById: input.createdById,
          updatedById: input.actorUserId,
        },
      }));

    const allowed = await this.canChangeVisibility(
      input.actorUserId,
      current.privacyControllerUserId,
      input.moduleId,
    );
    if (!allowed) {
      if (input.householdRole === 'ADMIN') {
        throw new AuthorizationChangeError(HOUSEHOLD_ADMIN_PRIVACY_DENIED);
      }
      throw new AuthorizationChangeError(PRIVACY_CONTROLLER_DENIED);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.recordPrivacySelectedUser.deleteMany({
        where: { privacyId: current.id },
      });
      await tx.recordPrivacyController.update({
        where: { id: current.id },
        data: {
          visibility: input.visibility,
          updatedById: input.actorUserId,
        },
      });
      if (input.visibility === 'SELECTED_USERS') {
        for (const userId of input.selectedUserIds ?? []) {
          await tx.recordPrivacySelectedUser.create({
            data: { privacyId: current.id, userId },
          });
        }
      }
      if (this.audit !== undefined) {
        await this.audit.record(
          {
            actor: userActor(input.actorUserId),
            action: 'PERMISSION_CHANGED',
            resourceType: input.resourceType,
            resourceId: input.resourceId,
            moduleId: input.moduleId,
            householdId: input.householdId,
            metadata: {
              permissionChange: 'visibility',
              visibility: input.visibility,
            },
          },
          tx,
        );
      }
    });
  }

  async read(input: {
    moduleId: string;
    resourceType: string;
    resourceId: string;
  }): Promise<{
    privacyControllerUserId: string;
    visibility: HouseholdRecordVisibility;
    selectedUserIds: string[];
  } | null> {
    const row = await this.prisma.recordPrivacyController.findFirst({
      where: {
        moduleId: input.moduleId,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        ...whereNotDeleted(),
      },
      include: { selectedUsers: true },
    });
    if (row === null) {
      return null;
    }
    return {
      privacyControllerUserId: row.privacyControllerUserId,
      visibility: row.visibility,
      selectedUserIds: row.selectedUsers.map((entry) => entry.userId),
    };
  }

  async assertCanChangeVisibility(input: {
    actorUserId: string;
    householdRole: 'ADMIN' | 'MEMBER';
    controllerUserId: string;
    moduleId: string;
  }): Promise<void> {
    const allowed = await this.canChangeVisibility(
      input.actorUserId,
      input.controllerUserId,
      input.moduleId,
    );
    if (allowed) {
      return;
    }
    if (input.householdRole === 'ADMIN') {
      throw new AuthorizationChangeError(HOUSEHOLD_ADMIN_PRIVACY_DENIED);
    }
    throw new AuthorizationChangeError(PRIVACY_CONTROLLER_DENIED);
  }

  private async canChangeVisibility(
    actorUserId: string,
    controllerUserId: string,
    moduleId: string,
  ): Promise<boolean> {
    if (actorUserId === controllerUserId) {
      return true;
    }
    const grants = await this.prisma.accessGrant.findMany({
      where: {
        granteeUserId: actorUserId,
        moduleId,
        canDelegate: true,
        effect: 'ALLOW',
        revokedAt: null,
        ...whereNotDeleted(),
      },
    });
    if (grants.some((grant) => grant.grantorUserId === controllerUserId)) {
      return true;
    }
    const management = await this.prisma.managementRelationship.findFirst({
      where: {
        managerUserId: actorUserId,
        subjectUserId: controllerUserId,
        canDelegate: true,
        revokedAt: null,
        status: { in: ['ACTIVE', 'PENDING_REVIEW'] },
        ...whereNotDeleted(),
      },
    });
    return management !== null;
  }

  private find(input: {
    moduleId: string;
    resourceType: string;
    resourceId: string;
  }) {
    return this.prisma.recordPrivacyController.findFirst({
      where: {
        moduleId: input.moduleId,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        ...whereNotDeleted(),
      },
    });
  }
}
