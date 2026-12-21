import type { AuthorizationService } from '../authorization/authorization.service.js';
import { AuthorizationDeniedError } from '../authorization/authorization-decision.js';
import { EventDeliveryError } from './event-errors.js';
import { receiptKey, type IdempotencyStore } from './idempotency-store.js';
import { readIdempotencyKey, validateEventPayload } from './payload-schema.js';
import type { BoundEvents } from './event-registration.js';
import {
  INLINE_EVENT_ATTEMPTS,
  copyPayload,
  eventLabel,
  type EventDeliveryReceipt,
  type EventEnvelope,
  type EventHandlerContext,
  type EventPrincipal,
  type EventSubscribeRegistration,
  type PublishEventRequest,
  type PublishEventResult,
  type SubscriberDeliveryResult,
} from './event-types.js';
import { toEventJobData, type EventJobData } from './event-job-data.js';

export interface EventAuthorizer {
  authorizeSubscriber(
    principal: Parameters<AuthorizationService['authorizeSubscriber']>[0],
    check: Parameters<AuthorizationService['authorizeSubscriber']>[1],
  ): ReturnType<AuthorizationService['authorizeSubscriber']>;
}

export async function publishEvent(input: {
  bound: BoundEvents;
  request: PublishEventRequest;
  authorize: EventAuthorizer;
  store: IdempotencyStore;
  enqueue: (data: EventJobData) => Promise<string>;
  onDenied?: (message: string) => void;
}): Promise<PublishEventResult> {
  const publisher = input.bound.requirePublisher(
    input.request.moduleId,
    input.request.name,
    input.request.version,
  );
  const payload = validateEventPayload(
    publisher.contract,
    input.request.payload,
  );
  const idempotencyKey = readIdempotencyKey(publisher.contract, payload);
  const envelope: EventEnvelope = {
    name: publisher.contract.name,
    version: publisher.contract.version,
    producerModuleId: publisher.contract.moduleId,
    payload,
    idempotencyKey,
    principal: input.request.principal,
  };

  const deliveries: SubscriberDeliveryResult[] = [];
  const failures: DeliveryFailure[] = [];
  for (const subscriber of input.bound.subscribersFor(
    envelope.name,
    envelope.version,
  )) {
    try {
      const result = await deliverSubscriber({
        subscriber,
        envelope,
        authorize: input.authorize,
        store: input.store,
        enqueue: input.enqueue,
      });
      deliveries.push(result);
      if (result.outcome === 'denied' && result.reason !== null) {
        input.onDenied?.(
          `Subscriber ${result.moduleId} did not handle ${eventLabel(envelope.name, envelope.version)}: ${result.reason}`,
        );
      }
    } catch (error: unknown) {
      failures.push({ message: errorDetail(error), cause: error });
    }
  }

  if (failures.length > 0) {
    throw deliveryFailure(envelope, failures);
  }

  return {
    name: envelope.name,
    version: envelope.version,
    idempotencyKey,
    deliveries,
  };
}

export async function deliverSubscriber(input: {
  subscriber: EventSubscribeRegistration;
  envelope: EventEnvelope;
  authorize: EventAuthorizer;
  store: IdempotencyStore;
  enqueue: (data: EventJobData) => Promise<string>;
}): Promise<SubscriberDeliveryResult> {
  if (input.subscriber.delivery === 'async') {
    const decision = await authorizeDelivery(
      input.subscriber,
      input.envelope,
      input.authorize,
    );
    if (decision.outcome === 'denied') {
      return {
        moduleId: input.subscriber.moduleId,
        delivery: 'async',
        outcome: 'denied',
        reason: decision.reason,
        jobId: null,
      };
    }
    const jobId = await input.enqueue(
      toEventJobData(input.subscriber, input.envelope),
    );
    return {
      moduleId: input.subscriber.moduleId,
      delivery: 'async',
      outcome: 'queued',
      reason: null,
      jobId,
    };
  }

  const outcome = await deliverInline(input);
  return {
    moduleId: input.subscriber.moduleId,
    delivery: 'inline',
    outcome: outcome.outcome,
    reason: outcome.reason,
    jobId: null,
  };
}

/**
 * Retry a failing handler. A denial is not a failure and is not retried.
 * The idempotency key is recorded only after the handler returns.
 */
export async function deliverInline(input: {
  subscriber: EventSubscribeRegistration;
  envelope: EventEnvelope;
  authorize: EventAuthorizer;
  store: IdempotencyStore;
}): Promise<{ outcome: 'ran' | 'skipped' | 'denied'; reason: string | null }> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= INLINE_EVENT_ATTEMPTS; attempt += 1) {
    try {
      return await deliverOnce({ ...input, attempt });
    } catch (error: unknown) {
      lastError = error;
    }
  }

  throw new EventDeliveryError(
    `Subscriber ${input.subscriber.moduleId} failed ${eventLabel(input.envelope.name, input.envelope.version)} after ${INLINE_EVENT_ATTEMPTS} attempts: ${errorDetail(lastError)}`,
    { cause: lastError },
  );
}

export async function deliverOnce(input: {
  subscriber: EventSubscribeRegistration;
  envelope: EventEnvelope;
  authorize: EventAuthorizer;
  store: IdempotencyStore;
  attempt: number;
}): Promise<{ outcome: 'ran' | 'skipped' | 'denied'; reason: string | null }> {
  const decision = await authorizeDelivery(
    input.subscriber,
    input.envelope,
    input.authorize,
  );
  if (decision.outcome === 'denied') {
    return decision;
  }

  const principal = handlerPrincipal(
    input.subscriber,
    input.envelope.principal,
  );
  const receipt = receiptFor(input.subscriber, input.envelope, principal);
  const context = handlerContext(
    input.subscriber,
    input.envelope,
    principal,
    input.attempt,
  );

  try {
    const outcome = await input.store.runOnce(
      receiptKey(receipt),
      receipt,
      () => input.subscriber.handle(context),
    );
    return { outcome, reason: null };
  } catch (error: unknown) {
    if (error instanceof AuthorizationDeniedError) {
      return { outcome: 'denied', reason: error.message };
    }
    throw error;
  }
}

async function authorizeDelivery(
  subscriber: EventSubscribeRegistration,
  envelope: EventEnvelope,
  authorize: EventAuthorizer,
): Promise<{ outcome: 'allowed' } | { outcome: 'denied'; reason: string }> {
  if (subscriber.systemPolicy !== undefined) {
    return { outcome: 'allowed' };
  }

  const permission = subscriber.permission;
  if (permission === undefined) {
    throw new EventDeliveryError(
      `Subscriber ${subscriber.moduleId} has no permission for ${eventLabel(envelope.name, envelope.version)}.`,
    );
  }

  const principal = envelope.principal;
  const decision = await authorize.authorizeSubscriber(
    {
      userId: principal.kind === 'user' ? principal.userId : null,
      activeHouseholdId: principal.householdId,
    },
    {
      moduleId: subscriber.moduleId,
      permission,
    },
  );
  if (!decision.allowed) {
    return { outcome: 'denied', reason: decision.message };
  }
  return { outcome: 'allowed' };
}

function handlerPrincipal(
  subscriber: EventSubscribeRegistration,
  principal: EventPrincipal,
): EventPrincipal {
  if (subscriber.systemPolicy === undefined) {
    return principal;
  }
  return {
    kind: 'system',
    identity: subscriber.systemPolicy,
    householdId: principal.householdId,
  };
}

function handlerContext(
  subscriber: EventSubscribeRegistration,
  envelope: EventEnvelope,
  principal: EventPrincipal,
  attempt: number,
): EventHandlerContext {
  return {
    name: envelope.name,
    version: envelope.version,
    producerModuleId: envelope.producerModuleId,
    payload: copyPayload(envelope.payload),
    idempotencyKey: envelope.idempotencyKey,
    principal,
    householdId: principal.householdId,
    operation: subscriber.operation,
    attempt,
  };
}

function receiptFor(
  subscriber: EventSubscribeRegistration,
  envelope: EventEnvelope,
  principal: EventPrincipal,
): EventDeliveryReceipt {
  return {
    subscriberModuleId: subscriber.moduleId,
    eventName: envelope.name,
    eventVersion: envelope.version,
    idempotencyKey: envelope.idempotencyKey,
    householdId: principal.householdId,
    operation: subscriber.operation,
    principalUserId: principal.kind === 'user' ? principal.userId : null,
    systemIdentity: principal.kind === 'system' ? principal.identity : null,
  };
}

interface DeliveryFailure {
  message: string;
  cause: unknown;
}

function deliveryFailure(
  envelope: EventEnvelope,
  failures: readonly DeliveryFailure[],
): EventDeliveryError {
  const first = failures[0];
  if (failures.length === 1 && first !== undefined) {
    return new EventDeliveryError(first.message, { cause: first.cause });
  }
  return new EventDeliveryError(
    `Event ${eventLabel(envelope.name, envelope.version)} delivery failed:\n${failures
      .map((failure) => `- ${failure.message}`)
      .join('\n')}`,
  );
}

function errorDetail(error: unknown): string {
  if (error instanceof Error && error.message.trim() !== '') {
    return error.message.trim();
  }
  return 'Unknown event delivery error.';
}
