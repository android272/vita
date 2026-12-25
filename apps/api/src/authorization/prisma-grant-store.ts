import { Injectable } from '@nestjs/common';
import type { RecordOwnership } from '@vita/contracts';
import { PrismaService } from '../prisma/prisma.service.js';
import { whereNotDeleted } from '../repository/where-active.js';
import {
  grantMatchesResource,
  type AuthorizationGrantStore,
  type GrantLookup,
  type LiveAccessGrant,
  type LiveActor,
  type LiveGrantFacts,
  type LiveManagementGrant,
  type LivePrivacyController,
} from './grant-store.js';

@Injectable()
export class PrismaAuthorizationGrantStore implements AuthorizationGrantStore {
  constructor(private readonly prisma: PrismaService) {}

  async load(query: GrantLookup): Promise<LiveGrantFacts> {
    const ownerUserId = ownerIdOf(query.ownership);
    const [actor, owner, grants, management, privacy] = await Promise.all([
      this.loadActor(query.actorUserId),
      ownerUserId === null
        ? Promise.resolve(null)
        : this.loadActor(ownerUserId),
      this.loadGrants(query),
      ownerUserId === null
        ? Promise.resolve([])
        : this.loadManagement(query.actorUserId, ownerUserId, query.moduleId),
      this.loadPrivacy(query),
    ]);
    return { actor, owner, grants, management, privacy };
  }

  private async loadActor(userId: string): Promise<LiveActor | null> {
    const row = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        accountState: true,
        active: true,
      },
    });
    if (row === null) {
      return null;
    }
    return {
      userId: row.id,
      role: row.role,
      accountState: row.accountState,
      active: row.active,
    };
  }

  private async loadGrants(query: GrantLookup): Promise<LiveAccessGrant[]> {
    const rows = await this.prisma.accessGrant.findMany({
      where: {
        granteeUserId: query.actorUserId,
        moduleId: query.moduleId,
        revokedAt: null,
        ...whereNotDeleted(),
      },
    });
    return rows
      .filter((row) =>
        grantMatchesResource(
          {
            moduleId: row.moduleId,
            resourceType: row.resourceType,
            resourceId: row.resourceId,
          },
          {
            moduleId: query.moduleId,
            ...(query.resourceType === undefined
              ? {}
              : { resourceType: query.resourceType }),
            ...(query.resourceId === undefined
              ? {}
              : { resourceId: query.resourceId }),
          },
        ),
      )
      .map((row) => ({
        id: row.id,
        grantorUserId: row.grantorUserId,
        granteeUserId: row.granteeUserId,
        ownerUserId: row.ownerUserId,
        ownershipScope: row.ownershipScope,
        moduleId: row.moduleId,
        resourceType: row.resourceType,
        resourceId: row.resourceId,
        profileId: row.profileId,
        permissions: row.permissions,
        effect: row.effect,
        canDelegate: row.canDelegate,
      }));
  }

  private async loadManagement(
    managerUserId: string,
    subjectUserId: string,
    moduleId: string,
  ): Promise<LiveManagementGrant[]> {
    const rows = await this.prisma.managementRelationship.findMany({
      where: {
        managerUserId,
        subjectUserId,
        revokedAt: null,
        status: { in: ['ACTIVE', 'PENDING_REVIEW'] },
        ...whereNotDeleted(),
      },
      include: { moduleGrants: true },
    });
    const grants: LiveManagementGrant[] = [];
    for (const row of rows) {
      for (const moduleGrant of row.moduleGrants) {
        if (moduleGrant.moduleId !== moduleId) {
          continue;
        }
        grants.push({
          relationshipId: row.id,
          managerUserId: row.managerUserId,
          subjectUserId: row.subjectUserId,
          status: row.status,
          canDelegate: row.canDelegate,
          moduleId: moduleGrant.moduleId,
          profileId: moduleGrant.profileId,
          permissions: moduleGrant.permissions,
          moduleCanDelegate: moduleGrant.canDelegate,
        });
      }
    }
    return grants;
  }

  private async loadPrivacy(
    query: GrantLookup,
  ): Promise<LivePrivacyController | null> {
    if (
      query.resourceType === undefined ||
      query.resourceId === undefined ||
      query.resourceType.trim() === '' ||
      query.resourceId.trim() === ''
    ) {
      return null;
    }
    const row = await this.prisma.recordPrivacyController.findFirst({
      where: {
        moduleId: query.moduleId,
        resourceType: query.resourceType,
        resourceId: query.resourceId,
        ...whereNotDeleted(),
      },
      include: { selectedUsers: true },
    });
    if (row === null) {
      return null;
    }
    return {
      householdId: row.householdId,
      moduleId: row.moduleId,
      resourceType: row.resourceType,
      resourceId: row.resourceId,
      privacyControllerUserId: row.privacyControllerUserId,
      visibility: row.visibility,
      selectedUserIds: row.selectedUsers.map((entry) => entry.userId),
    };
  }
}

function ownerIdOf(ownership: RecordOwnership): string | null {
  if (ownership.scope !== 'PERSONAL') {
    return null;
  }
  const owner = ownership.ownerUserId?.trim() ?? '';
  return owner === '' ? null : owner;
}
