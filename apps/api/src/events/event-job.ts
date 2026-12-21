import { EventJobError } from './event-errors.js';
import type { EventAuthorizer } from './deliver-event.js';
import { deliverOnce } from './deliver-event.js';
import type { IdempotencyStore } from './idempotency-store.js';
import type { BoundEvents } from './event-registration.js';
import {
  parseEventJobData,
  type EventJobData,
  type EventJobResult,
} from './event-job-data.js';
import { readIdempotencyKey, validateEventPayload } from './payload-schema.js';
import {
  eventLabel,
  type EventEnvelope,
  type EventSubscribeRegistration,
} from './event-types.js';

/**
 * One attempt of a queued delivery.
 * BullMQ retries when this throws. A permission denial returns instead, so
 * the job is not retried and the handler does not run.
 * Permission is checked again here unless the handler names a system policy.
 */
export async function runQueuedEvent(
  value: unknown,
  input: {
    bound: BoundEvents;
    authorize: EventAuthorizer;
    store: IdempotencyStore;
    attempt: number;
  },
): Promise<EventJobResult> {
  const data = parseEventJobData(value);
  const subscriber = input.bound.requireSubscriber(
    data.subscriberModuleId,
    data.eventName,
    data.eventVersion,
  );
  assertJobMatchesSubscriber(data, subscriber);
  const payload = validateEventPayload(subscriber.contract, data.payload);
  const idempotencyKey = readIdempotencyKey(subscriber.contract, payload);
  if (idempotencyKey !== data.idempotencyKey) {
    throw new EventJobError(
      `Event job idempotency key does not match ${subscriber.contract.idempotency} on ${eventLabel(data.eventName, data.eventVersion)}.`,
    );
  }

  const envelope: EventEnvelope = {
    name: data.eventName,
    version: data.eventVersion,
    producerModuleId: data.producerModuleId,
    payload,
    idempotencyKey,
    principal: data.principal,
  };
  const outcome = await deliverOnce({
    subscriber,
    envelope,
    authorize: input.authorize,
    store: input.store,
    attempt: input.attempt,
  });
  return { outcome: outcome.outcome, reason: outcome.reason };
}

function assertJobMatchesSubscriber(
  data: EventJobData,
  subscriber: EventSubscribeRegistration,
): void {
  if (data.producerModuleId !== subscriber.contract.moduleId) {
    throw new EventJobError(
      'Event job producer does not match the subscriber contract.',
    );
  }
  if (data.operation !== subscriber.operation) {
    throw new EventJobError(
      'Event job operation does not match the registered handler.',
    );
  }
  if ((subscriber.permission ?? null) !== data.permission) {
    throw new EventJobError(
      'Event job permission does not match the registered handler.',
    );
  }
  if ((subscriber.systemPolicy ?? null) !== data.systemPolicy) {
    throw new EventJobError(
      'Event job system policy does not match the registered handler.',
    );
  }
}
