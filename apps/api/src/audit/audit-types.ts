import type { Prisma } from '../generated/prisma/client.js';

export const AUDIT_ACTIONS = [
  'CREATED',
  'UPDATED',
  'DELETED',
  'PERMISSION_CHANGED',
  'MANAGEMENT_CHANGED',
  'ADMIN_ACTION',
  'DOWNLOADED',
  'EXPORTED',
  'SENSITIVE_READ',
  'PERSONAL_READ',
  'PRIVATE_READ',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_ACTOR_KINDS = ['USER', 'SYSTEM'] as const;
export type AuditActorKind = (typeof AUDIT_ACTOR_KINDS)[number];

export const AUDIT_CONTEXTS = [
  'DIRECT',
  'AUTOMATED',
  'INTEGRATION',
  'ADMIN',
] as const;
export type AuditContext = (typeof AUDIT_CONTEXTS)[number];

export const AUDIT_OUTCOMES = ['SUCCESS', 'DENIED'] as const;
export type AuditOutcome = (typeof AUDIT_OUTCOMES)[number];

export const AUDIT_SENSITIVITIES = ['STANDARD', 'SENSITIVE'] as const;
export type AuditSensitivity = (typeof AUDIT_SENSITIVITIES)[number];

export const AUDIT_READ_KINDS = [
  'standard-household',
  'personal',
  'private',
  'sensitive',
] as const;
export type AuditReadKind = (typeof AUDIT_READ_KINDS)[number];

/** Repeated Sensitive, personal, private, and download views collapse inside this window. */
export const AUDIT_READ_WINDOW_MS = 5 * 60 * 1000;

export { HIDE_ACCESS_HISTORY_KEY } from '../settings/core-settings.js';

export type AuditTransaction = Prisma.TransactionClient;

export interface AuditActor {
  userId: string | null;
  kind: AuditActorKind;
  process?: string;
}

export interface AuditRecordInput {
  actor: AuditActor;
  action: AuditAction;
  resourceType: string;
  resourceId?: string | null;
  moduleId: string;
  householdId?: string | null;
  ownerUserId?: string | null;
  sensitivity?: AuditSensitivity;
  outcome?: AuditOutcome;
  context?: AuditContext;
  metadata?: Prisma.InputJsonValue | null;
  occurredAt?: Date;
}

export interface AuditReadInput {
  actor: AuditActor;
  resourceType: string;
  resourceId: string;
  moduleId: string;
  householdId?: string | null;
  ownerUserId?: string | null;
  sensitivity?: AuditSensitivity;
  readKind: AuditReadKind;
  /** Shopping PRIVATE or SELECTED_USERS. */
  privateRecord?: boolean;
}

export interface AuditEventRecord {
  id: string;
  occurredAt: string;
  actorUserId: string | null;
  actorKind: AuditActorKind;
  actorProcess: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  moduleId: string;
  householdId: string | null;
  ownerUserId: string | null;
  sensitivity: AuditSensitivity;
  outcome: AuditOutcome;
  context: AuditContext;
}

export type AuditNavigationStatus =
  'available' | 'deleted' | 'unauthorized' | 'unavailable';

export interface AuditNavigationDescriptor {
  eventId: string;
  moduleId: string;
  resourceType: string;
  resourceId: string | null;
  available: boolean;
  href: string | null;
  status: AuditNavigationStatus;
}

export interface AuditHistoryResponse {
  hidden: boolean;
  events: AuditEventRecord[];
}

export interface AuditRecorder {
  record(input: AuditRecordInput, tx?: AuditTransaction): Promise<void>;
  recordRead(input: AuditReadInput, tx?: AuditTransaction): Promise<void>;
  recordDownload(
    input: Omit<AuditRecordInput, 'action'> & {
      personal?: boolean;
    },
    tx?: AuditTransaction,
  ): Promise<void>;
  recordExport(
    input: Omit<AuditRecordInput, 'action'>,
    tx?: AuditTransaction,
  ): Promise<void>;
}

export function userActor(userId: string): AuditActor {
  return { userId, kind: 'USER' };
}

export function systemActor(
  process: string,
  userId?: string | null,
): AuditActor {
  return {
    userId: userId ?? null,
    kind: 'SYSTEM',
    process,
  };
}
