import type {
  AuthorizationGrantStore,
  GrantLookup,
  LiveAccessGrant,
  LiveActor,
  LiveGrantFacts,
  LiveManagementGrant,
  LivePrivacyController,
} from './grant-store.js';
import { grantMatchesResource } from './grant-store.js';

/** In-memory grant store for policy unit tests. Production uses Prisma. */
export class MemoryAuthorizationGrantStore implements AuthorizationGrantStore {
  actors = new Map<string, LiveActor>();
  grants: LiveAccessGrant[] = [];
  management: LiveManagementGrant[] = [];
  privacy: LivePrivacyController[] = [];
  loads = 0;

  async load(query: GrantLookup): Promise<LiveGrantFacts> {
    this.loads += 1;
    const ownerUserId =
      query.ownership.scope === 'PERSONAL'
        ? (query.ownership.ownerUserId ?? null)
        : null;
    return {
      actor:
        this.actors.get(query.actorUserId) ?? defaultActor(query.actorUserId),
      owner:
        ownerUserId === null
          ? null
          : (this.actors.get(ownerUserId) ?? defaultActor(ownerUserId)),
      grants: this.grants.filter(
        (grant) =>
          grant.granteeUserId === query.actorUserId &&
          grantMatchesResource(grant, {
            moduleId: query.moduleId,
            ...(query.resourceType === undefined
              ? {}
              : { resourceType: query.resourceType }),
            ...(query.resourceId === undefined
              ? {}
              : { resourceId: query.resourceId }),
          }),
      ),
      management: this.management.filter(
        (grant) =>
          grant.managerUserId === query.actorUserId &&
          grant.subjectUserId === ownerUserId &&
          grant.moduleId === query.moduleId &&
          grant.status !== 'REVOKED',
      ),
      privacy:
        this.privacy.find(
          (row) =>
            row.moduleId === query.moduleId &&
            row.resourceType === query.resourceType &&
            row.resourceId === query.resourceId,
        ) ?? null,
    };
  }
}

function defaultActor(userId: string): LiveActor {
  return {
    userId,
    role: 'MEMBER',
    accountState: 'LOGIN_ENABLED',
    active: true,
  };
}
