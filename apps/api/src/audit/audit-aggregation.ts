import { AUDIT_READ_WINDOW_MS } from './audit-types.js';

export interface AuditWindowQuery {
  actorUserId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  since: Date;
}

/**
 * Collapse repeated views of the same resource by the same actor inside
 * one window. Append-only storage cannot increment a counter, so a match
 * means "do not insert another row".
 */
export function aggregationWindowStart(
  now: Date,
  windowMs: number = AUDIT_READ_WINDOW_MS,
): Date {
  return new Date(now.getTime() - windowMs);
}

export function shouldSkipRepeatedView(existingCount: number): boolean {
  return existingCount > 0;
}

export function windowQuery(input: {
  actorUserId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  now?: Date;
  windowMs?: number;
}): AuditWindowQuery {
  const now = input.now ?? new Date();
  return {
    actorUserId: input.actorUserId,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    since: aggregationWindowStart(now, input.windowMs ?? AUDIT_READ_WINDOW_MS),
  };
}
