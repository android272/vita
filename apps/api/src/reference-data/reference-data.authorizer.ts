import { Injectable } from '@nestjs/common';
import { AuthorizationDeniedError } from '../authorization/authorization-decision.js';
import { AuthorizationService } from '../authorization/authorization.service.js';
import {
  CATALOG_READ_CHECKS,
  CATALOG_WRITE_CHECKS,
  combineCatalogDecisions,
  type CatalogAction,
} from '../catalog/catalog-access.js';
import { InvalidUserInputError } from '../repository/user-input.js';
import { UserRepository } from '../repository/user.repository.js';
import {
  actorHouseholdId,
  actorUserId,
  requireActor,
  type ReferenceDataActor,
} from './reference-data.actor.js';
import { ReferenceDataForbiddenError } from './reference-data.errors.js';

/**
 * Catalog readers can read instance-wide reference data.
 * Custom writes follow catalog write access. Import and administration
 * require an instance admin, matching NutritionImportAuthorizer.
 */
@Injectable()
export class ReferenceDataAuthorizer {
  constructor(
    private readonly authorization: AuthorizationService,
    private readonly users: UserRepository,
  ) {}

  async assertCanRead(actor: ReferenceDataActor): Promise<void> {
    const required = requireActor(actor);
    if (required.kind === 'system') {
      return;
    }
    await this.assertCatalog(required, 'read');
    const decision = await this.authorization.authorizeReferenceData(
      {
        userId: required.userId,
        activeHouseholdId: required.householdId,
      },
      { action: 'read' },
    );
    if (!decision.allowed) {
      throw new AuthorizationDeniedError(decision);
    }
  }

  async assertCanWriteCustom(actor: ReferenceDataActor): Promise<void> {
    const required = requireActor(actor);
    if (required.kind !== 'user') {
      throw new ReferenceDataForbiddenError(
        'Custom reference data requires a signed-in household member.',
      );
    }
    await this.assertCatalog(required, 'write');
    const decision = await this.authorization.authorizeReferenceData(
      {
        userId: required.userId,
        activeHouseholdId: required.householdId,
      },
      { action: 'write' },
    );
    if (!decision.allowed) {
      throw new AuthorizationDeniedError(decision);
    }
  }

  async assertCanAdminister(actor: ReferenceDataActor): Promise<void> {
    const required = requireActor(actor);
    if (required.kind === 'system') {
      return;
    }
    await this.assertAdmin(required.userId, required.householdId);
  }

  async canAccessCustomEntity(
    actor: ReferenceDataActor,
    entity: {
      id: string;
      householdId: string | null;
      createdById: string | null;
    },
    action: 'read' | 'write',
  ): Promise<boolean> {
    if (entity.householdId === null) {
      return actor.kind === 'system' || actor.kind === 'user';
    }
    if (actor.kind === 'system') {
      return false;
    }
    if (entity.householdId !== actor.householdId) {
      return false;
    }
    const decision = await this.authorization.authorizeReferenceData(
      {
        userId: actor.userId,
        activeHouseholdId: actor.householdId,
      },
      {
        action,
        resourceId: entity.id,
        ownership: {
          scope: 'HOUSEHOLD',
          householdId: entity.householdId,
          visibility: 'HOUSEHOLD',
          ...(entity.createdById === null
            ? {}
            : { privacyControllerUserId: entity.createdById }),
        },
      },
    );
    return decision.allowed;
  }

  private async assertCatalog(
    actor: Extract<ReferenceDataActor, { kind: 'user' }>,
    action: CatalogAction,
  ): Promise<void> {
    const checks =
      action === 'read' ? CATALOG_READ_CHECKS : CATALOG_WRITE_CHECKS;
    const decisions = await Promise.all(
      checks.map((check) =>
        this.authorization.authorize(
          {
            userId: actor.userId,
            householdId: actor.householdId,
            moduleId: check.moduleId,
            permission: check.permission,
          },
          { activeHouseholdId: actor.householdId },
        ),
      ),
    );
    const decision = combineCatalogDecisions(decisions);
    if (!decision.allowed) {
      throw new AuthorizationDeniedError(decision);
    }
  }

  private async assertAdmin(
    userId: string,
    householdId: string,
  ): Promise<void> {
    let user;
    try {
      user = await this.users.findById(userId);
    } catch (error: unknown) {
      if (error instanceof InvalidUserInputError) {
        throw new ReferenceDataForbiddenError('Admin role is required.');
      }
      throw error;
    }
    if (user === null || !user.active || user.role !== 'ADMIN') {
      throw new ReferenceDataForbiddenError('Admin role is required.');
    }
    const decision = await this.authorization.authorizeReferenceImport({
      userId: user.id,
      activeHouseholdId: householdId,
    });
    if (!decision.allowed) {
      throw new AuthorizationDeniedError(decision);
    }
  }
}

export function principalFromActor(actor: ReferenceDataActor): {
  userId: string | null;
  householdId: string | null;
} {
  return {
    userId: actorUserId(actor),
    householdId: actorHouseholdId(actor),
  };
}
