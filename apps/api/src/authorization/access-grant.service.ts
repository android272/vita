import { Injectable, Optional } from '@nestjs/common';
import type { OwnershipScope } from '@vita/contracts';
import { AuditService } from '../audit/audit.service.js';
import { userActor } from '../audit/audit-types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { whereNotDeleted } from '../repository/where-active.js';
import {
  permissionsForProfile,
  type ProfileCatalog,
} from './access-profiles.js';
import {
  AuthorizationChangeError,
  DELEGATION_DENIED,
  PERSONAL_ACCESS_DENIED,
} from './authorization-errors.js';
import { isServerAdmin, permissionsExceed } from './authority.js';
import type { LiveActor } from './grant-store.js';

export interface SharePersonalInput {
  actorUserId: string;
  ownerUserId: string;
  granteeUserId: string;
  moduleId: string;
  profileId: string;
  catalog: ProfileCatalog;
  householdId?: string | null;
  resourceType?: string | null;
  resourceId?: string | null;
  canDelegate?: boolean;
  effect?: 'ALLOW' | 'DENY';
}

export interface ShareHouseholdInput {
  actorUserId: string;
  householdId: string;
  granteeUserId: string;
  moduleId: string;
  profileId: string;
  catalog: ProfileCatalog;
  resourceType: string;
  resourceId: string;
  privacyControllerUserId: string;
  canDelegate?: boolean;
}

@Injectable()
export class AccessGrantService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async sharePersonal(input: SharePersonalInput): Promise<{ id: string }> {
    const actor = await this.requireActor(input.actorUserId);
    await this.requireActor(input.ownerUserId);
    const permissions = permissionsForProfile(input.profileId, input.catalog);
    if (isServerAdmin(actor) && actor.userId !== input.ownerUserId) {
      throw new AuthorizationChangeError(PERSONAL_ACCESS_DENIED);
    }
    if (actor.userId !== input.ownerUserId) {
      await this.assertDelegateCeiling(
        actor.userId,
        input.ownerUserId,
        input.moduleId,
        permissions,
        input.canDelegate === true,
      );
    } else if (permissionsExceed(permissions, input.catalog.permissions)) {
      throw new AuthorizationChangeError(DELEGATION_DENIED);
    }

    return this.prisma.$transaction(async (tx) => {
      const row = await tx.accessGrant.create({
        data: {
          householdId: input.householdId ?? null,
          grantorUserId: actor.userId,
          granteeUserId: input.granteeUserId,
          ownerUserId: input.ownerUserId,
          ownershipScope: 'PERSONAL',
          moduleId: input.moduleId,
          resourceType: input.resourceType ?? null,
          resourceId: input.resourceId ?? null,
          profileId: input.profileId,
          permissions,
          effect: input.effect ?? 'ALLOW',
          canDelegate: input.canDelegate === true,
          createdById: actor.userId,
          updatedById: actor.userId,
        },
      });
      await this.auditChange(tx, {
        actorUserId: actor.userId,
        action: 'PERMISSION_CHANGED',
        resourceType: 'access-grant',
        resourceId: row.id,
        moduleId: input.moduleId,
        householdId: input.householdId ?? null,
        ownerUserId: input.ownerUserId,
        metadata: {
          permissionChange: input.effect === 'DENY' ? 'deny' : 'share',
          profileId: input.profileId,
        },
      });
      return { id: row.id };
    });
  }

  async shareHouseholdRecord(
    input: ShareHouseholdInput,
  ): Promise<{ id: string }> {
    const actor = await this.requireActor(input.actorUserId);
    if (
      actor.userId !== input.privacyControllerUserId &&
      !(await this.delegateMayShare(
        actor.userId,
        input.privacyControllerUserId,
        input.moduleId,
      ))
    ) {
      throw new AuthorizationChangeError(PERSONAL_ACCESS_DENIED);
    }
    const permissions = permissionsForProfile(input.profileId, input.catalog);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.accessGrant.create({
        data: {
          householdId: input.householdId,
          grantorUserId: actor.userId,
          granteeUserId: input.granteeUserId,
          ownerUserId: null,
          ownershipScope: 'HOUSEHOLD' satisfies OwnershipScope,
          moduleId: input.moduleId,
          resourceType: input.resourceType,
          resourceId: input.resourceId,
          profileId: input.profileId,
          permissions,
          effect: 'ALLOW',
          canDelegate: input.canDelegate === true,
          createdById: actor.userId,
          updatedById: actor.userId,
        },
      });
      await this.auditChange(tx, {
        actorUserId: actor.userId,
        action: 'PERMISSION_CHANGED',
        resourceType: 'access-grant',
        resourceId: row.id,
        moduleId: input.moduleId,
        householdId: input.householdId,
        ownerUserId: null,
        metadata: {
          permissionChange: 'share-household',
          profileId: input.profileId,
        },
      });
      return { id: row.id };
    });
  }

  async revoke(actorUserId: string, grantId: string): Promise<void> {
    const actor = await this.requireActor(actorUserId);
    const grant = await this.prisma.accessGrant.findFirst({
      where: { id: grantId, revokedAt: null, ...whereNotDeleted() },
    });
    if (grant === null) {
      throw new AuthorizationChangeError('Grant was not found.', 404);
    }
    if (grant.ownershipScope === 'PERSONAL') {
      const ownerUserId = grant.ownerUserId ?? '';
      if (isServerAdmin(actor) && actor.userId !== ownerUserId) {
        throw new AuthorizationChangeError(PERSONAL_ACCESS_DENIED);
      }
      if (
        actor.userId !== ownerUserId &&
        actor.userId !== grant.grantorUserId
      ) {
        throw new AuthorizationChangeError(PERSONAL_ACCESS_DENIED);
      }
    } else if (grant.grantorUserId !== actor.userId) {
      throw new AuthorizationChangeError(PERSONAL_ACCESS_DENIED);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.accessGrant.update({
        where: { id: grant.id },
        data: { revokedAt: new Date(), updatedById: actor.userId },
      });
      await this.auditChange(tx, {
        actorUserId: actor.userId,
        action: 'PERMISSION_CHANGED',
        resourceType: 'access-grant',
        resourceId: grant.id,
        moduleId: grant.moduleId,
        householdId: grant.householdId,
        ownerUserId: grant.ownerUserId,
        metadata: { permissionChange: 'revoke' },
      });
    });
  }

  private async assertDelegateCeiling(
    actorUserId: string,
    ownerUserId: string,
    moduleId: string,
    requested: readonly string[],
    wantsDelegate: boolean,
  ): Promise<void> {
    const held = await this.heldPersonalPermissions(
      actorUserId,
      ownerUserId,
      moduleId,
    );
    if (!held.canDelegate || permissionsExceed(requested, held.permissions)) {
      throw new AuthorizationChangeError(DELEGATION_DENIED);
    }
    if (wantsDelegate && !held.canDelegate) {
      throw new AuthorizationChangeError(DELEGATION_DENIED);
    }
  }

  private async heldPersonalPermissions(
    actorUserId: string,
    ownerUserId: string,
    moduleId: string,
  ): Promise<{ permissions: string[]; canDelegate: boolean }> {
    const grants = await this.prisma.accessGrant.findMany({
      where: {
        granteeUserId: actorUserId,
        ownerUserId,
        moduleId,
        effect: 'ALLOW',
        revokedAt: null,
        ...whereNotDeleted(),
      },
    });
    const management = await this.prisma.managementRelationship.findMany({
      where: {
        managerUserId: actorUserId,
        subjectUserId: ownerUserId,
        revokedAt: null,
        status: { in: ['ACTIVE', 'PENDING_REVIEW'] },
        ...whereNotDeleted(),
      },
      include: { moduleGrants: true },
    });
    const permissions = new Set<string>();
    let canDelegate = false;
    for (const grant of grants) {
      for (const permission of grant.permissions) {
        permissions.add(permission);
      }
      if (grant.canDelegate) {
        canDelegate = true;
      }
    }
    for (const relationship of management) {
      if (relationship.canDelegate) {
        canDelegate = true;
      }
      for (const moduleGrant of relationship.moduleGrants) {
        if (moduleGrant.moduleId !== moduleId) {
          continue;
        }
        for (const permission of moduleGrant.permissions) {
          permissions.add(permission);
        }
        if (moduleGrant.canDelegate) {
          canDelegate = true;
        }
      }
    }
    return { permissions: [...permissions], canDelegate };
  }

  private async delegateMayShare(
    actorUserId: string,
    controllerUserId: string,
    moduleId: string,
  ): Promise<boolean> {
    const held = await this.heldPersonalPermissions(
      actorUserId,
      controllerUserId,
      moduleId,
    );
    return held.canDelegate;
  }

  private async requireActor(userId: string): Promise<LiveActor> {
    const row = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, accountState: true, active: true },
    });
    if (row === null || !row.active) {
      throw new AuthorizationChangeError(PERSONAL_ACCESS_DENIED);
    }
    return {
      userId: row.id,
      role: row.role,
      accountState: row.accountState,
      active: row.active,
    };
  }

  private async auditChange(
    tx: Parameters<AuditService['record']>[1],
    input: {
      actorUserId: string;
      action: 'PERMISSION_CHANGED' | 'MANAGEMENT_CHANGED';
      resourceType: string;
      resourceId: string;
      moduleId: string;
      householdId: string | null;
      ownerUserId: string | null;
      metadata: Record<string, string>;
    },
  ): Promise<void> {
    if (this.audit === undefined) {
      return;
    }
    await this.audit.record(
      {
        actor: userActor(input.actorUserId),
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        moduleId: input.moduleId,
        householdId: input.householdId,
        ownerUserId: input.ownerUserId,
        metadata: input.metadata,
      },
      tx,
    );
  }
}
