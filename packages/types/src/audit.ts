export const AUDIT_NAVIGATION_STATUSES = [
  'available',
  'deleted',
  'unauthorized',
  'unavailable',
] as const;

export type AuditNavigationStatus = (typeof AUDIT_NAVIGATION_STATUSES)[number];

export interface AuditEventRecord {
  id: string;
  occurredAt: string;
  actorUserId: string | null;
  actorKind: 'USER' | 'SYSTEM';
  actorProcess: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  moduleId: string;
  householdId: string | null;
  ownerUserId: string | null;
  sensitivity: 'STANDARD' | 'SENSITIVE';
  outcome: 'SUCCESS' | 'DENIED';
  context: 'DIRECT' | 'AUTOMATED' | 'INTEGRATION' | 'ADMIN';
}

export interface AuditHistoryResponse {
  hidden: boolean;
  events: AuditEventRecord[];
}

export interface AuditNavigationDescriptor {
  eventId: string;
  moduleId: string;
  resourceType: string;
  resourceId: string | null;
  available: boolean;
  href: string | null;
  status: AuditNavigationStatus;
}
