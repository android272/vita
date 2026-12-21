import { describe, expect, it } from 'vitest';
import { denyAuthorization } from '../authorization/authorization-decision.js';
import {
  CATALOG_UNAVAILABLE_MESSAGE,
  combineCatalogDecisions,
} from './catalog-access.js';

const HOUSEHOLD = '22222222-2222-4222-8222-222222222222';

describe('combineCatalogDecisions', () => {
  it('allows the catalog when any consumer module allows it', () => {
    const decision = combineCatalogDecisions([
      denyAuthorization({
        reason: 'module-disabled',
        message: 'Module recipes is disabled.',
        moduleId: 'recipes',
        permission: 'recipes:read',
      }),
      {
        allowed: true,
        request: {
          userId: 'user',
          householdId: HOUSEHOLD,
          moduleId: 'pantry',
          permission: 'pantry:read',
        },
      },
    ]);

    expect(decision.allowed).toBe(true);
    if (decision.allowed) {
      expect(decision.request.householdId).toBe(HOUSEHOLD);
      expect(decision.request.moduleId).toBe('pantry');
    }
  });

  it('prefers a missing session over a disabled module', () => {
    const decision = combineCatalogDecisions([
      denyAuthorization({
        reason: 'module-disabled',
        message: 'Module recipes is disabled.',
        moduleId: 'recipes',
        permission: 'recipes:write',
      }),
      denyAuthorization({
        reason: 'unauthenticated',
        message: 'Authentication is required.',
        moduleId: 'pantry',
        permission: 'pantry:write',
      }),
    ]);

    expect(decision).toMatchObject({
      allowed: false,
      reason: 'unauthenticated',
    });
  });

  it('prefers a household mismatch and a non-member over module enablement', () => {
    const mismatch = combineCatalogDecisions([
      denyAuthorization({
        reason: 'household-mismatch',
        message: 'The household does not match the active household.',
        moduleId: 'recipes',
        permission: 'recipes:read',
      }),
      denyAuthorization({
        reason: 'module-disabled',
        message: 'Module pantry is disabled.',
        moduleId: 'pantry',
        permission: 'pantry:read',
      }),
    ]);
    const outsider = combineCatalogDecisions([
      denyAuthorization({
        reason: 'not-household-member',
        message: 'An active household membership is required.',
        moduleId: 'food-log',
        permission: 'food_log:read',
      }),
    ]);

    expect(mismatch).toMatchObject({ reason: 'household-mismatch' });
    expect(outsider).toMatchObject({ reason: 'not-household-member' });
  });

  it('says the catalog is unavailable when every consumer is disabled', () => {
    const decision = combineCatalogDecisions([
      denyAuthorization({
        reason: 'module-disabled',
        message: 'Module recipes is disabled.',
        moduleId: 'recipes',
        permission: 'recipes:read',
      }),
      denyAuthorization({
        reason: 'module-not-registered',
        message: 'Module pantry is not registered.',
        moduleId: 'pantry',
        permission: 'pantry:read',
      }),
    ]);

    expect(decision).toEqual({
      allowed: false,
      reason: 'module-disabled',
      message: CATALOG_UNAVAILABLE_MESSAGE,
      moduleId: 'recipes',
      permission: 'recipes:read',
    });
  });

  it('keeps an undeclared permission visible', () => {
    const decision = combineCatalogDecisions([
      denyAuthorization({
        reason: 'permission-not-declared',
        message: 'Permission catalog:read is not declared by module recipes.',
        moduleId: 'recipes',
        permission: 'catalog:read',
      }),
    ]);

    expect(decision).toMatchObject({ reason: 'permission-not-declared' });
  });

  it('rejects an empty decision list', () => {
    expect(() => combineCatalogDecisions([])).toThrow(
      'Catalog authorization received no decisions.',
    );
  });
});
