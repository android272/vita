import type {
  AuditEventRecord,
  AuditHistoryResponse,
  AuditNavigationDescriptor,
  AuditNavigationStatus,
} from '@vita/types';
import { AUDIT_NAVIGATION_STATUSES } from '@vita/types';
import { ApiClientError } from './api-error.js';

export function parseAuditHistory(
  body: unknown,
  url: string,
  status: number,
): AuditHistoryResponse {
  if (typeof body !== 'object' || body === null) {
    throw new ApiClientError('GET /audit/history returned a non-object.', {
      status,
      url,
    });
  }
  const record = body as Record<string, unknown>;
  if (typeof record.hidden !== 'boolean' || !Array.isArray(record.events)) {
    throw new ApiClientError(
      'GET /audit/history must include hidden and events.',
      { status, url },
    );
  }
  return {
    hidden: record.hidden,
    events: record.events.map((event, index) =>
      parseAuditEvent(event, url, status, index),
    ),
  };
}

export function parseAuditNavigation(
  body: unknown,
  url: string,
  status: number,
): AuditNavigationDescriptor {
  if (typeof body !== 'object' || body === null) {
    throw new ApiClientError(
      'GET /audit/events/:id/resource returned a non-object.',
      { status, url },
    );
  }
  const record = body as Record<string, unknown>;
  if (
    typeof record.eventId !== 'string' ||
    typeof record.moduleId !== 'string' ||
    typeof record.resourceType !== 'string' ||
    typeof record.available !== 'boolean' ||
    !isNavigationStatus(record.status)
  ) {
    throw new ApiClientError(
      'GET /audit/events/:id/resource returned an incomplete descriptor.',
      { status, url },
    );
  }
  return {
    eventId: record.eventId,
    moduleId: record.moduleId,
    resourceType: record.resourceType,
    resourceId:
      typeof record.resourceId === 'string' ? record.resourceId : null,
    available: record.available,
    href: typeof record.href === 'string' ? record.href : null,
    status: record.status,
  };
}

function parseAuditEvent(
  value: unknown,
  url: string,
  status: number,
  index: number,
): AuditEventRecord {
  if (typeof value !== 'object' || value === null) {
    throw new ApiClientError(
      `GET /audit/history events[${index}] must be an object.`,
      { status, url },
    );
  }
  const record = value as Record<string, unknown>;
  if (
    typeof record.id !== 'string' ||
    typeof record.occurredAt !== 'string' ||
    typeof record.action !== 'string' ||
    typeof record.resourceType !== 'string' ||
    typeof record.moduleId !== 'string'
  ) {
    throw new ApiClientError(
      `GET /audit/history events[${index}] is missing required fields.`,
      { status, url },
    );
  }
  return {
    id: record.id,
    occurredAt: record.occurredAt,
    actorUserId:
      typeof record.actorUserId === 'string' ? record.actorUserId : null,
    actorKind: record.actorKind === 'SYSTEM' ? 'SYSTEM' : 'USER',
    actorProcess:
      typeof record.actorProcess === 'string' ? record.actorProcess : null,
    action: record.action,
    resourceType: record.resourceType,
    resourceId:
      typeof record.resourceId === 'string' ? record.resourceId : null,
    moduleId: record.moduleId,
    householdId:
      typeof record.householdId === 'string' ? record.householdId : null,
    ownerUserId:
      typeof record.ownerUserId === 'string' ? record.ownerUserId : null,
    sensitivity: record.sensitivity === 'SENSITIVE' ? 'SENSITIVE' : 'STANDARD',
    outcome: record.outcome === 'DENIED' ? 'DENIED' : 'SUCCESS',
    context:
      record.context === 'AUTOMATED' ||
      record.context === 'INTEGRATION' ||
      record.context === 'ADMIN'
        ? record.context
        : 'DIRECT',
  };
}

function isNavigationStatus(value: unknown): value is AuditNavigationStatus {
  return (
    typeof value === 'string' &&
    (AUDIT_NAVIGATION_STATUSES as readonly string[]).includes(value)
  );
}
