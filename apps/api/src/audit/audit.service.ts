import { Injectable } from '@nestjs/common';
import type { AuditEvent, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { shouldSkipRepeatedView, windowQuery } from './audit-aggregation.js';
import { sanitizeAuditMetadata } from './audit-payload.js';
import { decideReadAudit } from './audit-read-policy.js';
import {
  AUDIT_ACTIONS,
  AUDIT_READ_WINDOW_MS,
  type AuditAction,
  type AuditEventRecord,
  type AuditReadInput,
  type AuditRecordInput,
  type AuditRecorder,
  type AuditTransaction,
} from './audit-types.js';

type AuditDb = PrismaService | AuditTransaction;

/**
 * Mandatory Core audit service. There is no setting or admin action that
 * turns recording off. Hiding the access-history UI is a display preference
 * only. Writes may join the caller's transaction so a mutation and its
 * audit row commit together.
 */
@Injectable()
export class AuditService implements AuditRecorder {
  constructor(private readonly prisma: PrismaService) {}

  /** Always true. Logging cannot be disabled. */
  loggingEnabled(): boolean {
    return true;
  }

  async record(input: AuditRecordInput, tx?: AuditTransaction): Promise<void> {
    if (!this.loggingEnabled()) {
      throw new Error('Audit logging cannot be disabled.');
    }
    const db: AuditDb = tx ?? this.prisma;
    await db.auditEvent.create({ data: toCreateData(input) });
  }

  async recordRead(
    input: AuditReadInput,
    tx?: AuditTransaction,
  ): Promise<void> {
    const decision = decideReadAudit(input);
    if (!decision.record) {
      return;
    }
    const db: AuditDb = tx ?? this.prisma;
    const query = windowQuery({
      actorUserId: input.actor.userId,
      action: decision.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
    });
    const existing = await db.auditEvent.count({
      where: {
        actorUserId: query.actorUserId,
        action: query.action,
        resourceType: query.resourceType,
        resourceId: query.resourceId,
        occurredAt: { gte: query.since },
      },
    });
    if (shouldSkipRepeatedView(existing)) {
      return;
    }
    await this.record(
      {
        actor: input.actor,
        action: decision.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        moduleId: input.moduleId,
        householdId: input.householdId,
        ownerUserId: input.ownerUserId,
        sensitivity: input.sensitivity ?? 'STANDARD',
        context: input.actor.kind === 'SYSTEM' ? 'AUTOMATED' : 'DIRECT',
        metadata: { windowMs: AUDIT_READ_WINDOW_MS },
      },
      tx,
    );
  }

  async recordDownload(
    input: Omit<AuditRecordInput, 'action'> & { personal?: boolean },
    tx?: AuditTransaction,
  ): Promise<void> {
    const db: AuditDb = tx ?? this.prisma;
    const query = windowQuery({
      actorUserId: input.actor.userId,
      action: 'DOWNLOADED',
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? null,
    });
    const existing = await db.auditEvent.count({
      where: {
        actorUserId: query.actorUserId,
        action: query.action,
        resourceType: query.resourceType,
        resourceId: query.resourceId,
        occurredAt: { gte: query.since },
      },
    });
    if (shouldSkipRepeatedView(existing)) {
      return;
    }
    const metadata =
      input.metadata === undefined || input.metadata === null
        ? { personal: input.personal === true }
        : input.metadata;
    await this.record(
      {
        ...input,
        action: 'DOWNLOADED',
        sensitivity:
          input.sensitivity ??
          (input.personal === true ? 'STANDARD' : 'STANDARD'),
        metadata,
      },
      tx,
    );
  }

  async recordExport(
    input: Omit<AuditRecordInput, 'action'>,
    tx?: AuditTransaction,
  ): Promise<void> {
    await this.record({ ...input, action: 'EXPORTED' }, tx);
  }

  /**
   * Interim visibility until household audit visibility is decided:
   * a user sees their own actions and activity on their own Personal records.
   */
  async listForViewer(viewerUserId: string): Promise<AuditEventRecord[]> {
    const rows = await this.prisma.auditEvent.findMany({
      where: {
        OR: [{ actorUserId: viewerUserId }, { ownerUserId: viewerUserId }],
      },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: 200,
    });
    return rows.map(toRecord);
  }

  async findVisible(
    viewerUserId: string,
    eventId: string,
  ): Promise<AuditEventRecord | null> {
    const row = await this.prisma.auditEvent.findUnique({
      where: { id: eventId },
    });
    if (row === null) {
      return null;
    }
    if (row.actorUserId !== viewerUserId && row.ownerUserId !== viewerUserId) {
      return null;
    }
    return toRecord(row);
  }
}

function toCreateData(input: AuditRecordInput): Prisma.AuditEventCreateInput {
  if (!(AUDIT_ACTIONS as readonly string[]).includes(input.action)) {
    throw new Error(`Unknown audit action "${input.action}".`);
  }
  if (input.resourceType.trim() === '') {
    throw new Error('Audit resourceType is required.');
  }
  if (input.moduleId.trim() === '') {
    throw new Error('Audit moduleId is required.');
  }
  if (input.actor.kind === 'USER' && (input.actor.userId ?? '').trim() === '') {
    throw new Error('A user audit actor requires a user id.');
  }
  const metadata = sanitizeAuditMetadata(input.metadata ?? undefined);
  return {
    occurredAt: input.occurredAt ?? new Date(),
    actorUserId: input.actor.userId,
    actorKind: input.actor.kind,
    actorProcess: input.actor.process ?? null,
    action: input.action,
    resourceType: input.resourceType.trim(),
    resourceId: emptyToNull(input.resourceId),
    moduleId: input.moduleId.trim(),
    householdId: emptyToNull(input.householdId),
    ownerUserId: emptyToNull(input.ownerUserId),
    sensitivity: input.sensitivity ?? 'STANDARD',
    outcome: input.outcome ?? 'SUCCESS',
    context:
      input.context ?? (input.actor.kind === 'SYSTEM' ? 'AUTOMATED' : 'DIRECT'),
    ...(metadata === undefined ? {} : { metadata }),
  };
}

function toRecord(row: AuditEvent): AuditEventRecord {
  return {
    id: row.id,
    occurredAt: row.occurredAt.toISOString(),
    actorUserId: row.actorUserId,
    actorKind: row.actorKind,
    actorProcess: row.actorProcess,
    action: row.action,
    resourceType: row.resourceType,
    resourceId: row.resourceId,
    moduleId: row.moduleId,
    householdId: row.householdId,
    ownerUserId: row.ownerUserId,
    sensitivity: row.sensitivity,
    outcome: row.outcome,
    context: row.context,
  };
}

function emptyToNull(value: string | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

export function isAuditAction(value: string): value is AuditAction {
  return (AUDIT_ACTIONS as readonly string[]).includes(value);
}
