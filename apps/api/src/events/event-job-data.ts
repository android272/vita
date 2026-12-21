import { EventJobError } from './event-errors.js';
import { copyPayload } from './event-types.js';
import type {
  EventEnvelope,
  EventPayload,
  EventPayloadValue,
  EventPrincipal,
  EventSubscribeRegistration,
} from './event-types.js';

export const EVENT_JOB_FIELDS = [
  'eventName',
  'eventVersion',
  'producerModuleId',
  'subscriberModuleId',
  'operation',
  'idempotencyKey',
  'payload',
  'principal',
  'permission',
  'systemPolicy',
] as const;

export interface EventJobData {
  eventName: string;
  eventVersion: number;
  producerModuleId: string;
  subscriberModuleId: string;
  operation: string;
  idempotencyKey: string;
  payload: EventPayload;
  principal: EventPrincipal;
  permission: string | null;
  systemPolicy: string | null;
}

export interface EventJobResult {
  outcome: 'ran' | 'skipped' | 'denied';
  reason: string | null;
}

export function toEventJobData(
  subscriber: EventSubscribeRegistration,
  envelope: EventEnvelope,
): EventJobData {
  return {
    eventName: envelope.name,
    eventVersion: envelope.version,
    producerModuleId: envelope.producerModuleId,
    subscriberModuleId: subscriber.moduleId,
    operation: subscriber.operation,
    idempotencyKey: envelope.idempotencyKey,
    payload: copyPayload(envelope.payload),
    principal: envelope.principal,
    permission: subscriber.permission ?? null,
    systemPolicy: subscriber.systemPolicy ?? null,
  };
}

export function parseEventJobData(value: unknown): EventJobData {
  const record = requireRecord(value, 'Event job must be a JSON object.');
  rejectExtra(record, EVENT_JOB_FIELDS, 'Event job');
  const eventName = requireNonEmptyString(record, 'eventName', 'Event job');
  const eventVersion = requirePositiveInteger(
    record,
    'eventVersion',
    'Event job',
  );
  return {
    eventName,
    eventVersion,
    producerModuleId: requireNonEmptyString(
      record,
      'producerModuleId',
      'Event job',
    ),
    subscriberModuleId: requireNonEmptyString(
      record,
      'subscriberModuleId',
      'Event job',
    ),
    operation: requireNonEmptyString(record, 'operation', 'Event job'),
    idempotencyKey: requireNonEmptyString(
      record,
      'idempotencyKey',
      'Event job',
    ),
    payload: parsePayload(record.payload),
    principal: parsePrincipal(record.principal),
    permission: parseNullableString(record, 'permission'),
    systemPolicy: parseNullableString(record, 'systemPolicy'),
  };
}

export function parseEventJobResult(value: unknown): EventJobResult {
  const record = requireRecord(
    value,
    'Event job returned an unexpected result.',
  );
  rejectExtra(record, ['outcome', 'reason'], 'Event job result');
  const outcome = record.outcome;
  if (outcome !== 'ran' && outcome !== 'skipped' && outcome !== 'denied') {
    throw new EventJobError('Event job returned an unexpected result.');
  }
  const reason = record.reason;
  if (reason !== null && typeof reason !== 'string') {
    throw new EventJobError('Event job returned an unexpected result.');
  }
  return { outcome, reason };
}

function parsePayload(value: unknown): EventPayload {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new EventJobError('Event job payload must be a JSON object.');
  }
  const payload: { [key: string]: EventPayloadValue } = {};
  for (const key of Object.keys(value)) {
    const entry = (value as Record<string, unknown>)[key];
    if (!isPayloadValue(entry)) {
      throw new EventJobError(
        `Event job payload field "${key}" must be a string, finite number, boolean, or null.`,
      );
    }
    payload[key] = entry;
  }
  return payload;
}

function parsePrincipal(value: unknown): EventPrincipal {
  const record = requireRecord(
    value,
    'Event job principal must be a JSON object.',
  );
  const householdId = parseHousehold(record);
  if (record.kind === 'user') {
    rejectExtra(
      record,
      ['kind', 'userId', 'householdId'],
      'Event job principal',
    );
    return {
      kind: 'user',
      userId: requireNonEmptyString(record, 'userId', 'Event job principal'),
      householdId,
    };
  }
  if (record.kind === 'system') {
    rejectExtra(
      record,
      ['kind', 'identity', 'householdId'],
      'Event job principal',
    );
    return {
      kind: 'system',
      identity: requireNonEmptyString(
        record,
        'identity',
        'Event job principal',
      ),
      householdId,
    };
  }
  throw new EventJobError(
    'Event job principal kind must be "user" or "system".',
  );
}

function parseHousehold(record: Record<string, unknown>): string | null {
  if (!Object.hasOwn(record, 'householdId')) {
    throw new EventJobError('Event job principal is missing "householdId".');
  }
  const householdId = record.householdId;
  if (householdId === null) {
    return null;
  }
  if (typeof householdId !== 'string' || householdId.trim() === '') {
    throw new EventJobError(
      'Event job principal householdId must be a non-empty string or null.',
    );
  }
  return householdId;
}

function parseNullableString(
  record: Record<string, unknown>,
  key: string,
): string | null {
  if (!Object.hasOwn(record, key)) {
    throw new EventJobError(`Event job is missing "${key}".`);
  }
  const value = record[key];
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new EventJobError(
      `Event job field "${key}" must be a string or null.`,
    );
  }
  return value;
}

function requireRecord(
  value: unknown,
  message: string,
): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new EventJobError(message);
  }
  return value as Record<string, unknown>;
}

function rejectExtra(
  record: Record<string, unknown>,
  allowed: readonly string[],
  label: string,
): void {
  const allowedSet = new Set(allowed);
  const extras = Object.keys(record)
    .filter((key) => !allowedSet.has(key))
    .sort();
  if (extras.length > 0) {
    throw new EventJobError(
      `${label} includes fields outside the contract: ${extras.join(', ')}.`,
    );
  }
}

function requireNonEmptyString(
  record: Record<string, unknown>,
  key: string,
  label: string,
): string {
  if (!Object.hasOwn(record, key)) {
    throw new EventJobError(`${label} is missing "${key}".`);
  }
  const value = record[key];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new EventJobError(
      `${label} field "${key}" must be a non-empty string.`,
    );
  }
  return value;
}

function requirePositiveInteger(
  record: Record<string, unknown>,
  key: string,
  label: string,
): number {
  if (!Object.hasOwn(record, key)) {
    throw new EventJobError(`${label} is missing "${key}".`);
  }
  const value = record[key];
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new EventJobError(
      `${label} field "${key}" must be an integer greater than or equal to 1.`,
    );
  }
  return value;
}

function isPayloadValue(value: unknown): value is EventPayloadValue {
  if (value === null || typeof value === 'boolean') {
    return true;
  }
  if (typeof value === 'string') {
    return true;
  }
  return typeof value === 'number' && Number.isFinite(value);
}
