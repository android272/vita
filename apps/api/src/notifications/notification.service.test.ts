import { describe, expect, it } from 'vitest';
import { AuthorizationService } from '../authorization/authorization.service.js';
import type { HouseholdAccess } from '../authorization/household-access.js';
import type { ModuleAccess } from '../authorization/module-access.js';
import { CoreV2AuthorizationPolicy } from '../authorization/core-v2-policy.js';
import { MemoryAuthorizationGrantStore } from '../authorization/memory-grant-store.js';
import { OpenHouseholdPolicy } from '../authorization/open-household-policy.js';
import type { ShoppingItemVisibility } from '../authorization/shopping-visibility.js';
import { NotificationResourceRegistry } from './notification-resource-registry.js';
import { buildNotificationPreview } from './notification-preview.js';

const USER = 'member-1';
const HOUSEHOLD = 'home-1';
const TITLE = 'secret saffron broth';

describe('notification delivery re-authorization', () => {
  it('does not deliver protected content after access is revoked', async () => {
    const grants = new MemoryAuthorizationGrantStore();
    const authorization = authorizer(grants, true);
    const allowed = await authorization.authorize(
      {
        userId: USER,
        householdId: HOUSEHOLD,
        moduleId: 'recipes',
        permission: 'recipes:read',
        resource: { type: 'recipe', id: 'recipe-1' },
        ownership: {
          scope: 'HOUSEHOLD',
          householdId: HOUSEHOLD,
          visibility: 'HOUSEHOLD',
          privacyControllerUserId: 'cook-1',
          sensitivity: 'STANDARD',
        },
      },
      { activeHouseholdId: HOUSEHOLD },
    );
    expect(allowed.allowed).toBe(true);

    const queued = buildNotificationPreview({
      authorized: allowed.allowed,
      moduleEnabled: true,
      hidden: false,
      locked: false,
      sensitivity: 'STANDARD',
      visibility: 'HOUSEHOLD',
      ownershipScope: 'HOUSEHOLD',
      preview: 'standard-title',
      moduleName: 'Recipes',
      recordTitle: TITLE,
    });
    expect(queued.body).toBe(TITLE);

    const revoked = await authorization.authorize(
      {
        userId: USER,
        householdId: HOUSEHOLD,
        moduleId: 'recipes',
        permission: 'recipes:read',
        resource: { type: 'recipe', id: 'recipe-1' },
        ownership: {
          scope: 'HOUSEHOLD',
          householdId: HOUSEHOLD,
          visibility: 'PRIVATE',
          privacyControllerUserId: 'cook-1',
          sensitivity: 'STANDARD',
        },
      },
      { activeHouseholdId: HOUSEHOLD },
    );
    expect(revoked.allowed).toBe(false);

    const delivered = buildNotificationPreview({
      authorized: revoked.allowed,
      moduleEnabled: true,
      hidden: false,
      locked: false,
      sensitivity: 'STANDARD',
      visibility: 'PRIVATE',
      ownershipScope: 'HOUSEHOLD',
      preview: 'standard-title',
      moduleName: 'Recipes',
      recordTitle: TITLE,
    });
    expect(delivered.outcome).toBe('drop');
    expect(`${delivered.title} ${delivered.body}`).not.toContain(TITLE);
  });

  it('registers resource resolvers without a Core module-id list', () => {
    const registry = new NotificationResourceRegistry();
    registry.register({
      resourceType: 'sample-note',
      load: async () => null,
    });
    expect(registry.get('sample-note')?.resourceType).toBe('sample-note');
    expect(() =>
      registry.register({
        resourceType: 'sample-note',
        load: async () => null,
      }),
    ).toThrow(/already registered/);
  });
});

function authorizer(
  grants: MemoryAuthorizationGrantStore,
  enabled: boolean,
): AuthorizationService {
  const modules: ModuleAccess = {
    describe: async () => ({
      registered: true,
      enabled,
      permissions: ['recipes:read', 'recipes:write'],
    }),
  };
  const members: HouseholdAccess = {
    isActiveMember: async () => true,
  };
  const shopping: ShoppingItemVisibility = {
    canSee: async () => true,
  };
  const household = new OpenHouseholdPolicy(shopping);
  const policy = new CoreV2AuthorizationPolicy(household, grants);
  return new AuthorizationService(modules, members, policy);
}
