import type {
  AuditAction,
  AuditReadInput,
  AuditReadKind,
} from './audit-types.js';

export type AuditReadDecision =
  { record: false } | { record: true; action: AuditAction };

/**
 * Ordinary Standard household reads are excluded.
 * Sensitive reads, cross-user personal reads, and cross-user private reads
 * produce individual entries. Repeated views in a window are collapsed by
 * the aggregation helper in AuditService.
 */
export function decideReadAudit(input: AuditReadInput): AuditReadDecision {
  const sensitivity = input.sensitivity ?? 'STANDARD';
  if (sensitivity === 'SENSITIVE' || input.readKind === 'sensitive') {
    return { record: true, action: 'SENSITIVE_READ' };
  }

  const actorId = input.actor.userId;
  const ownerId = input.ownerUserId ?? null;
  const crossUser = actorId !== null && ownerId !== null && actorId !== ownerId;

  if (input.readKind === 'personal' && crossUser) {
    return { record: true, action: 'PERSONAL_READ' };
  }
  if (
    (input.readKind === 'private' || input.privateRecord === true) &&
    crossUser
  ) {
    return { record: true, action: 'PRIVATE_READ' };
  }
  return { record: false };
}

export function downloadNeedsIndividualEntry(input: {
  personal?: boolean;
  sensitivity?: 'STANDARD' | 'SENSITIVE';
}): boolean {
  return input.personal === true || input.sensitivity === 'SENSITIVE';
}

export function isOrdinaryHouseholdRead(kind: AuditReadKind): boolean {
  return kind === 'standard-household';
}
