import type {
  AuthorizationDecision,
  AuthorizationDenial,
} from '../authorization/authorization-decision.js';

/**
 * Kitchen modules that read or write the shared catalog.
 * The catalog is Core data, not a module, so access is allowed when any
 * one of these enabled modules declares the matching permission.
 * Shopping and meal planning reach foods through those modules.
 */
export const CATALOG_READ_CHECKS = [
  { moduleId: 'recipes', permission: 'recipes:read' },
  { moduleId: 'pantry', permission: 'pantry:read' },
  { moduleId: 'food-log', permission: 'food_log:read' },
] as const;

export const CATALOG_WRITE_CHECKS = [
  { moduleId: 'recipes', permission: 'recipes:write' },
  { moduleId: 'pantry', permission: 'pantry:write' },
  { moduleId: 'food-log', permission: 'food_log:write' },
] as const;

export type CatalogAction = 'read' | 'write';

export const CATALOG_UNAVAILABLE_MESSAGE = 'The food catalog is not available.';

const PRINCIPAL_REASONS = new Set<AuthorizationDenial['reason']>([
  'unauthenticated',
  'household-mismatch',
  'not-household-member',
]);

/**
 * Combines one decision per catalog consumer.
 * An allow from any enabled consumer wins.
 * A principal denial (no session, wrong household, non-member) wins over a
 * disabled module, because those facts do not change between modules.
 * When every consumer is disabled or missing, the catalog is not available.
 */
export function combineCatalogDecisions(
  decisions: readonly AuthorizationDecision[],
): AuthorizationDecision {
  if (decisions.length === 0) {
    throw new Error('Catalog authorization received no decisions.');
  }
  const allowed = decisions.find((decision) => decision.allowed);
  if (allowed !== undefined) {
    return allowed;
  }
  const denials = decisions.filter(
    (decision): decision is AuthorizationDenial => !decision.allowed,
  );
  const principal = denials.find((denial) =>
    PRINCIPAL_REASONS.has(denial.reason),
  );
  if (principal !== undefined) {
    return principal;
  }
  const undeclared = denials.find(
    (denial) => denial.reason === 'permission-not-declared',
  );
  if (undeclared !== undefined) {
    return undeclared;
  }
  const first = denials[0];
  if (first === undefined) {
    throw new Error('Catalog authorization had no denial.');
  }
  return {
    allowed: false,
    reason: 'module-disabled',
    message: CATALOG_UNAVAILABLE_MESSAGE,
    moduleId: first.moduleId,
    permission: first.permission,
  };
}
