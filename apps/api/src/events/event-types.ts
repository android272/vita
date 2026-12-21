import type { EventContract } from '@vita/contracts';

/** In-process attempts before a subscriber error is raised to the publisher. */
export const INLINE_EVENT_ATTEMPTS = 3;

/** BullMQ attempts for one async delivery. Backoff is exponential. */
export const EVENT_JOB_ATTEMPTS = 3;

export const EVENT_JOB_BACKOFF_MS = 50;

export const EVENT_QUEUE_NAME = 'events';

export const EVENT_JOB_NAME = 'deliver';

export type EventDeliveryMode = 'inline' | 'async';

/** JSON values an event payload may hold after schema validation. */
export type EventPayloadValue = string | number | boolean | null;

export type EventPayload = { readonly [key: string]: EventPayloadValue };

/**
 * Who the delivery is for.
 * A user principal is the server actor. A system principal is a named policy.
 * Household id comes from the server, not from a client body.
 */
export type EventPrincipal =
  | {
      kind: 'user';
      userId: string;
      householdId: string | null;
    }
  | {
      kind: 'system';
      identity: string;
      householdId: string | null;
    };

export interface EventPublishRegistration {
  moduleId: string;
  contract: EventContract;
}

/**
 * Code bound to one `events.subscribes` entry.
 * Set `permission` or `systemPolicy`, not both.
 * `systemPolicy` skips the user permission check and is recorded as the actor.
 */
export interface EventSubscribeRegistration {
  moduleId: string;
  contract: EventContract;
  operation: string;
  delivery: EventDeliveryMode;
  handle: (context: EventHandlerContext) => Promise<void>;
  permission?: string;
  systemPolicy?: string;
}

export interface EventHandlerContext {
  name: string;
  version: number;
  producerModuleId: string;
  payload: EventPayload;
  idempotencyKey: string;
  principal: EventPrincipal;
  householdId: string | null;
  operation: string;
  attempt: number;
}

export interface EventEnvelope {
  name: string;
  version: number;
  producerModuleId: string;
  payload: EventPayload;
  idempotencyKey: string;
  principal: EventPrincipal;
}

export interface PublishEventRequest {
  moduleId: string;
  name: string;
  version: number;
  payload: unknown;
  principal: EventPrincipal;
}

export type SubscriberOutcome = 'ran' | 'skipped' | 'denied' | 'queued';

export interface SubscriberDeliveryResult {
  moduleId: string;
  delivery: EventDeliveryMode;
  outcome: SubscriberOutcome;
  reason: string | null;
  jobId: string | null;
}

export interface PublishEventResult {
  name: string;
  version: number;
  idempotencyKey: string;
  deliveries: readonly SubscriberDeliveryResult[];
}

export interface EventDeliveryReceipt {
  subscriberModuleId: string;
  eventName: string;
  eventVersion: number;
  idempotencyKey: string;
  householdId: string | null;
  operation: string;
  principalUserId: string | null;
  systemIdentity: string | null;
}

export function eventLabel(name: string, version: number): string {
  return `${name} version ${version}`;
}

export function eventIdentity(name: string, version: number): string {
  return `${name}@${version}`;
}

/** Module id, event name, and version. Module ids do not contain `:`. */
export function handlerKey(
  moduleId: string,
  name: string,
  version: number,
): string {
  return `${moduleId}:${eventIdentity(name, version)}`;
}

export function deliveryKey(input: {
  subscriberModuleId: string;
  eventName: string;
  eventVersion: number;
  idempotencyKey: string;
}): string {
  return `${input.subscriberModuleId}:${input.eventName}@${input.eventVersion}:${input.idempotencyKey}`;
}

export function copyPayload(payload: EventPayload): EventPayload {
  const copy: { [key: string]: EventPayloadValue } = {};
  for (const key of Object.keys(payload)) {
    const value = payload[key];
    if (value === undefined) {
      throw new Error(`Event payload is missing a value for "${key}".`);
    }
    copy[key] = value;
  }
  return copy;
}
