import type { AuditService } from './audit.service.js';
import {
  userActor,
  type AuditAction,
  type AuditContext,
  type AuditRecorder,
  type AuditSensitivity,
} from './audit-types.js';
import { noopAuditRecorder } from './noop-audit.js';

export function auditRecorder(
  audit: AuditService | AuditRecorder | undefined,
): AuditRecorder {
  return audit ?? noopAuditRecorder();
}

export async function recordChange(
  audit: AuditService | AuditRecorder | undefined,
  input: {
    actorUserId: string;
    action: AuditAction;
    resourceType: string;
    resourceId: string;
    moduleId: string;
    householdId?: string | null;
    ownerUserId?: string | null;
    sensitivity?: AuditSensitivity;
    context?: AuditContext;
    metadata?: { [key: string]: string | number | boolean | null };
  },
): Promise<void> {
  await auditRecorder(audit).record({
    actor: userActor(input.actorUserId),
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    moduleId: input.moduleId,
    householdId: input.householdId,
    ownerUserId: input.ownerUserId,
    sensitivity: input.sensitivity,
    context: input.context,
    metadata: input.metadata,
  });
}
