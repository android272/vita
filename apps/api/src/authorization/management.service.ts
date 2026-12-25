import { Injectable, Optional } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { userActor } from '../audit/audit-types.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { whereNotDeleted } from '../repository/where-active.js';
import {
  permissionsForProfile,
  type ProfileCatalog,
} from './access-profiles.js';
import {
  AuthorizationChangeError,
  DELEGATION_DENIED,
  MANAGEMENT_DENIED,
} from './authorization-errors.js';
import {
  canControlManagement,
  isLoginCapableAdult,
  isServerAdmin,
  permissionsExceed,
} from './authority.js';
import type { LiveActor } from './grant-store.js';

export interface ManagementModuleInput {
  moduleId: string;
  profileId: string;
  catalog: ProfileCatalog;
  canDelegate?: boolean;
}

export interface GrantManagementInput {
  actorUserId: string;
  managerUserId: string;
  subjectUserId: string;
  modules: readonly ManagementModuleInput[];
  canDelegate?: boolean;
}

export interface ProvisionManagerInput {
  managerUserId: string;
  modules?: readonly ManagementModuleInput[];
  canDelegate?: boolean;
}

type Tx = Prisma.TransactionClient;

@Injectable()
export class ManagementService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async grant(input: GrantManagementInput): Promise<{ id: string }> {
    if (input.managerUserId === input.subjectUserId) {
      throw new AuthorizationChangeError(MANAGEMENT_DENIED, 400);
    }
    const actor = await this.requireActor(input.actorUserId);
    const subject = await this.requireActor(input.subjectUserId);
    await this.requireActor(input.managerUserId);

    if (isServerAdmin(actor) && actor.userId !== subject.userId) {
      throw new AuthorizationChangeError(MANAGEMENT_DENIED);
    }
    if (
      actor.userId === input.managerUserId &&
      actor.userId !== subject.userId
    ) {
      throw new AuthorizationChangeError(DELEGATION_DENIED);
    }

    if (canControlManagement(actor, subject)) {
      return this.writeRelationship(input, actor.userId, false);
    }

    if (!isLoginCapableAdult(subject)) {
      await this.assertDelegatedManagement(actor, input);
      return this.writeRelationship(input, actor.userId, false);
    }

    throw new AuthorizationChangeError(MANAGEMENT_DENIED);
  }

  /**
   * Initial managers for an IDENTITY_ONLY identity. Called from provisioning
   * inside the same transaction as the identity insert.
   */
  async establishInitialManagers(
    tx: Tx,
    input: {
      subjectUserId: string;
      grantedById: string;
      managers: readonly ProvisionManagerInput[];
    },
  ): Promise<void> {
    for (const manager of input.managers) {
      if (manager.managerUserId === input.subjectUserId) {
        throw new AuthorizationChangeError(MANAGEMENT_DENIED, 400);
      }
      if (manager.managerUserId === input.grantedById) {
        const grantor = await tx.user.findUnique({
          where: { id: input.grantedById },
          select: { role: true },
        });
        if (grantor?.role === 'ADMIN') {
          throw new AuthorizationChangeError(MANAGEMENT_DENIED);
        }
      }
      const created = await tx.managementRelationship.create({
        data: {
          managerUserId: manager.managerUserId,
          subjectUserId: input.subjectUserId,
          status: 'ACTIVE',
          grantedById: input.grantedById,
          canDelegate: manager.canDelegate === true,
          reviewRequired: false,
          createdById: input.grantedById,
          updatedById: input.grantedById,
          moduleGrants: {
            create: (manager.modules ?? []).map((moduleGrant) => ({
              moduleId: moduleGrant.moduleId,
              profileId: moduleGrant.profileId,
              permissions: permissionsForProfile(
                moduleGrant.profileId,
                moduleGrant.catalog,
              ),
              canDelegate: moduleGrant.canDelegate === true,
            })),
          },
        },
      });
      await this.auditChange(tx, {
        actorUserId: input.grantedById,
        resourceId: created.id,
        ownerUserId: input.subjectUserId,
        metadata: {
          managementChange: 'provision',
        },
      });
    }
    await this.flagConflicts(tx, input.subjectUserId);
  }

  async flagForLoginReview(
    tx: Tx,
    subjectUserId: string,
    actorUserId: string,
  ): Promise<void> {
    const rows = await tx.managementRelationship.findMany({
      where: {
        subjectUserId,
        revokedAt: null,
        status: 'ACTIVE',
        ...whereNotDeleted(),
      },
    });
    for (const row of rows) {
      await tx.managementRelationship.update({
        where: { id: row.id },
        data: {
          status: 'PENDING_REVIEW',
          reviewRequired: true,
          updatedById: actorUserId,
        },
      });
      await this.auditChange(tx, {
        actorUserId,
        resourceId: row.id,
        ownerUserId: subjectUserId,
        metadata: { managementChange: 'review-required' },
      });
    }
  }

  async confirmReview(
    actorUserId: string,
    relationshipId: string,
  ): Promise<void> {
    const actor = await this.requireActor(actorUserId);
    const row = await this.requireLive(relationshipId);
    if (actor.userId !== row.subjectUserId) {
      throw new AuthorizationChangeError(MANAGEMENT_DENIED);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.managementRelationship.update({
        where: { id: row.id },
        data: {
          status: 'ACTIVE',
          reviewRequired: false,
          updatedById: actor.userId,
        },
      });
      await this.auditChange(tx, {
        actorUserId: actor.userId,
        resourceId: row.id,
        ownerUserId: row.subjectUserId,
        metadata: { managementChange: 'review-confirmed' },
      });
    });
  }

  async revoke(actorUserId: string, relationshipId: string): Promise<void> {
    const actor = await this.requireActor(actorUserId);
    const row = await this.requireLive(relationshipId);
    const subject = await this.requireActor(row.subjectUserId);
    if (isServerAdmin(actor) && actor.userId !== subject.userId) {
      throw new AuthorizationChangeError(MANAGEMENT_DENIED);
    }
    const ownerControls = canControlManagement(actor, subject);
    const managerSelf = actor.userId === row.managerUserId;
    if (!ownerControls && !managerSelf) {
      if (isLoginCapableAdult(subject)) {
        throw new AuthorizationChangeError(MANAGEMENT_DENIED);
      }
      const delegation = await this.managerAuthority(
        actor.userId,
        subject.userId,
      );
      if (!delegation.canDelegate) {
        throw new AuthorizationChangeError(MANAGEMENT_DENIED);
      }
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.managementRelationship.update({
        where: { id: row.id },
        data: {
          status: 'REVOKED',
          revokedAt: new Date(),
          reviewRequired: false,
          updatedById: actor.userId,
        },
      });
      await this.auditChange(tx, {
        actorUserId: actor.userId,
        resourceId: row.id,
        ownerUserId: row.subjectUserId,
        metadata: { managementChange: 'revoke' },
      });
    });
  }

  async flagConflicts(
    tx: Tx | PrismaService,
    subjectUserId: string,
  ): Promise<void> {
    const [restrictions, arrangements] = await Promise.all([
      tx.subjectRestriction.count({
        where: { subjectUserId, ...whereNotDeleted() },
      }),
      tx.guardianshipArrangement.count({
        where: { subjectUserId, ...whereNotDeleted() },
      }),
    ]);
    if (restrictions === 0 || arrangements === 0) {
      return;
    }
    const existing = await tx.authorizationConflict.findFirst({
      where: {
        subjectUserId,
        kind: 'guardianship-vs-subject-restriction',
      },
    });
    if (existing !== null) {
      return;
    }
    await tx.authorizationConflict.create({
      data: {
        subjectUserId,
        kind: 'guardianship-vs-subject-restriction',
        details: {
          note: 'Precedence is undecided. Flagged for review.',
        },
      },
    });
  }

  private async writeRelationship(
    input: GrantManagementInput,
    grantedById: string,
    reviewRequired: boolean,
  ): Promise<{ id: string }> {
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.managementRelationship.create({
        data: {
          managerUserId: input.managerUserId,
          subjectUserId: input.subjectUserId,
          status: reviewRequired ? 'PENDING_REVIEW' : 'ACTIVE',
          grantedById,
          canDelegate: input.canDelegate === true,
          reviewRequired,
          createdById: grantedById,
          updatedById: grantedById,
          moduleGrants: {
            create: input.modules.map((moduleGrant) => ({
              moduleId: moduleGrant.moduleId,
              profileId: moduleGrant.profileId,
              permissions: permissionsForProfile(
                moduleGrant.profileId,
                moduleGrant.catalog,
              ),
              canDelegate: moduleGrant.canDelegate === true,
            })),
          },
        },
      });
      await this.auditChange(tx, {
        actorUserId: grantedById,
        resourceId: created.id,
        ownerUserId: input.subjectUserId,
        metadata: {
          managementChange: 'grant',
        },
      });
      await this.flagConflicts(tx, input.subjectUserId);
      return { id: created.id };
    });
  }

  private async assertDelegatedManagement(
    actor: LiveActor,
    input: GrantManagementInput,
  ): Promise<void> {
    const held = await this.managerAuthority(actor.userId, input.subjectUserId);
    if (!held.canDelegate) {
      throw new AuthorizationChangeError(DELEGATION_DENIED);
    }
    if (input.canDelegate === true && !held.canDelegate) {
      throw new AuthorizationChangeError(DELEGATION_DENIED);
    }
    for (const moduleGrant of input.modules) {
      const requested = permissionsForProfile(
        moduleGrant.profileId,
        moduleGrant.catalog,
      );
      const ceiling = held.modules.get(moduleGrant.moduleId) ?? [];
      if (permissionsExceed(requested, ceiling)) {
        throw new AuthorizationChangeError(DELEGATION_DENIED);
      }
      if (moduleGrant.canDelegate === true) {
        throw new AuthorizationChangeError(DELEGATION_DENIED);
      }
    }
  }

  private async managerAuthority(
    managerUserId: string,
    subjectUserId: string,
  ): Promise<{ canDelegate: boolean; modules: Map<string, string[]> }> {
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
    const modules = new Map<string, string[]>();
    let canDelegate = false;
    for (const row of rows) {
      if (row.canDelegate) {
        canDelegate = true;
      }
      for (const grant of row.moduleGrants) {
        modules.set(grant.moduleId, [...grant.permissions]);
        if (grant.canDelegate) {
          canDelegate = true;
        }
      }
    }
    return { canDelegate, modules };
  }

  private async requireLive(id: string) {
    const row = await this.prisma.managementRelationship.findFirst({
      where: { id, revokedAt: null, ...whereNotDeleted() },
    });
    if (row === null) {
      throw new AuthorizationChangeError(
        'Management relationship was not found.',
        404,
      );
    }
    return row;
  }

  private async requireActor(userId: string): Promise<LiveActor> {
    const row = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, accountState: true, active: true },
    });
    if (row === null || !row.active) {
      throw new AuthorizationChangeError(MANAGEMENT_DENIED);
    }
    return {
      userId: row.id,
      role: row.role,
      accountState: row.accountState,
      active: row.active,
    };
  }

  private async auditChange(
    tx: Tx,
    input: {
      actorUserId: string;
      resourceId: string;
      ownerUserId: string;
      metadata: Record<string, string>;
    },
  ): Promise<void> {
    if (this.audit === undefined) {
      return;
    }
    await this.audit.record(
      {
        actor: userActor(input.actorUserId),
        action: 'MANAGEMENT_CHANGED',
        resourceType: 'management-relationship',
        resourceId: input.resourceId,
        moduleId: 'core',
        ownerUserId: input.ownerUserId,
        metadata: input.metadata,
      },
      tx,
    );
  }
}
