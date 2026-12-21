import { Injectable } from '@nestjs/common';
import { authorizationHttpException } from '../authorization/authorization-decision.js';
import {
  AuthorizationService,
  principalFromRequest,
} from '../authorization/authorization.service.js';
import {
  readClientHouseholdId,
  type ClientHouseholdClaim,
} from '../authorization/client-household.js';
import {
  CATALOG_READ_CHECKS,
  CATALOG_WRITE_CHECKS,
  combineCatalogDecisions,
  type CatalogAction,
} from './catalog-access.js';
import type { CatalogActor } from './food.service.js';

/**
 * Authorizes a catalog read or write through AuthorizationService.
 * The user and household come from the session. A client household id is
 * only a claim and is rejected when it differs.
 */
@Injectable()
export class CatalogAuthorizer {
  constructor(private readonly authorization: AuthorizationService) {}

  async authorize(
    request: { user?: unknown },
    action: CatalogAction,
    claim: ClientHouseholdClaim,
  ): Promise<CatalogActor> {
    const principal = principalFromRequest(request);
    const checks =
      action === 'read' ? CATALOG_READ_CHECKS : CATALOG_WRITE_CHECKS;
    const decisions = await Promise.all(
      checks.map((check) =>
        this.authorization.authorize(
          {
            userId: principal.userId ?? '',
            householdId: principal.activeHouseholdId,
            moduleId: check.moduleId,
            permission: check.permission,
          },
          {
            activeHouseholdId: principal.activeHouseholdId,
            ...(claim.supplied ? { clientHouseholdId: claim.householdId } : {}),
          },
        ),
      ),
    );
    const decision = combineCatalogDecisions(decisions);
    if (!decision.allowed) {
      throw authorizationHttpException(decision);
    }
    const householdId = decision.request.householdId;
    if (householdId === null || householdId.trim() === '') {
      throw new Error('Catalog access was allowed without a household.');
    }
    return { userId: decision.request.userId, householdId };
  }
}

export function claimFromHouseholdQuery(value: unknown): ClientHouseholdClaim {
  if (value === undefined) {
    return { supplied: false };
  }
  const householdId = Array.isArray(value) ? value[0] : value;
  return readClientHouseholdId({ householdId });
}
