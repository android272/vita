import {
  EVENT_SENSITIVITIES,
  isEventNameForModule,
  isIdempotencyKey,
  isModuleId,
  isPermissionId,
  type EventContract,
  type ModuleManifest,
} from '@vita/contracts';
import { EventRegistrationError, EventSchemaError } from './event-errors.js';
import { compilePayloadSchema, stableJson } from './payload-schema.js';
import {
  eventIdentity,
  eventLabel,
  handlerKey,
  type EventDeliveryMode,
  type EventPublishRegistration,
  type EventSubscribeRegistration,
} from './event-types.js';

const OPERATION_MAX = 128;

export interface BoundEvents {
  requirePublisher(
    moduleId: string,
    name: string,
    version: number,
  ): EventPublishRegistration;
  subscribersFor(
    name: string,
    version: number,
  ): readonly EventSubscribeRegistration[];
  requireSubscriber(
    moduleId: string,
    name: string,
    version: number,
  ): EventSubscribeRegistration;
}

/**
 * Match manifest `events` lists to registered handlers.
 * A declaration without a handler, or a handler without a declaration, fails.
 * Call this at API startup. Do not catch the error and continue.
 */
export function bindEvents(
  manifests: readonly ModuleManifest[],
  publishers: readonly EventPublishRegistration[],
  subscribers: readonly EventSubscribeRegistration[],
): BoundEvents {
  const problems: string[] = [];
  const publisherMap = new Map<string, EventPublishRegistration>();
  const subscriberMap = new Map<string, EventSubscribeRegistration>();
  const contracts = new Map<string, EventContract>();

  for (const publisher of publishers) {
    const problem = validatePublisher(publisher);
    if (problem !== null) {
      problems.push(problem);
      continue;
    }
    rememberContract(contracts, publisher.contract, problems);
    const key = handlerKey(
      publisher.moduleId,
      publisher.contract.name,
      publisher.contract.version,
    );
    if (publisherMap.has(key)) {
      problems.push(
        `Handler for ${eventLabel(publisher.contract.name, publisher.contract.version)} registered by ${publisher.moduleId} is registered more than once.`,
      );
      continue;
    }
    publisherMap.set(key, publisher);
  }

  for (const subscriber of subscribers) {
    const problem = validateSubscriber(subscriber);
    if (problem !== null) {
      problems.push(problem);
      continue;
    }
    rememberContract(contracts, subscriber.contract, problems);
    const key = handlerKey(
      subscriber.moduleId,
      subscriber.contract.name,
      subscriber.contract.version,
    );
    if (subscriberMap.has(key)) {
      problems.push(
        `Handler for ${eventLabel(subscriber.contract.name, subscriber.contract.version)} registered by ${subscriber.moduleId} is registered more than once.`,
      );
      continue;
    }
    subscriberMap.set(key, subscriber);
  }

  const declaredPublishes = new Map<string, EventContract>();
  const declaredSubscribes = new Map<string, EventContract>();
  for (const manifest of manifests) {
    for (const event of manifest.events.publishes) {
      declaredPublishes.set(
        handlerKey(manifest.id, event.name, event.version),
        event,
      );
    }
    for (const event of manifest.events.subscribes) {
      declaredSubscribes.set(
        handlerKey(manifest.id, event.name, event.version),
        event,
      );
    }
  }

  for (const [key, event] of declaredPublishes) {
    const handler = publisherMap.get(key);
    if (handler === undefined) {
      problems.push(
        `Event ${eventLabel(event.name, event.version)} is declared by ${moduleIdFromHandlerKey(key)} in events.publishes but has no handler.`,
      );
      continue;
    }
    pushMismatch(problems, handler.moduleId, handler.contract, event);
  }

  for (const [key, event] of declaredSubscribes) {
    const handler = subscriberMap.get(key);
    if (handler === undefined) {
      problems.push(
        `Event ${eventLabel(event.name, event.version)} is declared by ${moduleIdFromHandlerKey(key)} in events.subscribes but has no handler.`,
      );
      continue;
    }
    pushMismatch(problems, handler.moduleId, handler.contract, event);
  }

  for (const [key, handler] of publisherMap) {
    if (!declaredPublishes.has(key)) {
      problems.push(
        `Handler for ${eventLabel(handler.contract.name, handler.contract.version)} registered by ${handler.moduleId} has no matching events.publishes declaration.`,
      );
    }
  }

  for (const [key, handler] of subscriberMap) {
    if (!declaredSubscribes.has(key)) {
      problems.push(
        `Handler for ${eventLabel(handler.contract.name, handler.contract.version)} registered by ${handler.moduleId} has no matching events.subscribes declaration.`,
      );
    }
  }

  if (problems.length > 0) {
    throw new EventRegistrationError(
      `Event registration does not match the module manifests:\n${problems
        .map((problem) => `- ${problem}`)
        .join('\n')}`,
    );
  }

  const subscribersByEvent = new Map<string, EventSubscribeRegistration[]>();
  for (const subscriber of subscriberMap.values()) {
    const key = eventIdentity(
      subscriber.contract.name,
      subscriber.contract.version,
    );
    const list = subscribersByEvent.get(key) ?? [];
    list.push(subscriber);
    subscribersByEvent.set(key, list);
  }

  return {
    requirePublisher(moduleId, name, version) {
      const found = publisherMap.get(handlerKey(moduleId, name, version));
      if (found === undefined) {
        throw new EventRegistrationError(
          `Module ${moduleId} has no handler for ${eventLabel(name, version)}.`,
        );
      }
      return found;
    },
    subscribersFor(name, version) {
      return [...(subscribersByEvent.get(eventIdentity(name, version)) ?? [])];
    },
    requireSubscriber(moduleId, name, version) {
      const found = subscriberMap.get(handlerKey(moduleId, name, version));
      if (found === undefined) {
        throw new EventRegistrationError(
          `Event ${eventLabel(name, version)} has no handler registered for ${moduleId}.`,
        );
      }
      return found;
    },
  };
}

function rememberContract(
  contracts: Map<string, EventContract>,
  contract: EventContract,
  problems: string[],
): void {
  const key = eventIdentity(contract.name, contract.version);
  const existing = contracts.get(key);
  if (existing === undefined) {
    contracts.set(key, contract);
    return;
  }
  const differences = contractDifferences(existing, contract);
  if (differences.length > 0) {
    problems.push(
      `Event ${eventLabel(contract.name, contract.version)} is registered with conflicting contracts (${differences.join(', ')}).`,
    );
  }
}

function pushMismatch(
  problems: string[],
  moduleId: string,
  registered: EventContract,
  declared: EventContract,
): void {
  const differences = contractDifferences(registered, declared);
  if (differences.length === 0) {
    return;
  }
  problems.push(
    `Handler for ${eventLabel(declared.name, declared.version)} registered by ${moduleId} does not match the manifest declaration (${differences.join(', ')}).`,
  );
}

export function contractDifferences(
  left: EventContract,
  right: EventContract,
): string[] {
  const differences: string[] = [];
  if (left.name !== right.name) {
    differences.push('name');
  }
  if (left.version !== right.version) {
    differences.push('version');
  }
  if (left.moduleId !== right.moduleId) {
    differences.push('moduleId');
  }
  if (left.sensitivity !== right.sensitivity) {
    differences.push('sensitivity');
  }
  if (left.idempotency !== right.idempotency) {
    differences.push('idempotency');
  }
  if (stableJson(left.payloadSchema) !== stableJson(right.payloadSchema)) {
    differences.push('payloadSchema');
  }
  return differences;
}

function validatePublisher(publisher: EventPublishRegistration): string | null {
  if (!isModuleId(publisher.moduleId)) {
    return `Publisher module id ${JSON.stringify(publisher.moduleId)} is not a module id.`;
  }
  const contractProblem = validateContract(publisher.contract);
  if (contractProblem !== null) {
    return contractProblem;
  }
  if (publisher.moduleId !== publisher.contract.moduleId) {
    return `Handler for ${eventLabel(publisher.contract.name, publisher.contract.version)} is registered by ${publisher.moduleId} but the contract producer is ${publisher.contract.moduleId}.`;
  }
  return null;
}

function validateSubscriber(
  subscriber: EventSubscribeRegistration,
): string | null {
  if (!isModuleId(subscriber.moduleId)) {
    return `Subscriber module id ${JSON.stringify(subscriber.moduleId)} is not a module id.`;
  }
  const contractProblem = validateContract(subscriber.contract);
  if (contractProblem !== null) {
    return contractProblem;
  }
  if (!isOperation(subscriber.operation)) {
    return `Handler for ${eventLabel(subscriber.contract.name, subscriber.contract.version)} registered by ${subscriber.moduleId} must name an operation without whitespace.`;
  }
  if (!isDeliveryMode(subscriber.delivery)) {
    return `Handler for ${eventLabel(subscriber.contract.name, subscriber.contract.version)} registered by ${subscriber.moduleId} must set delivery to "inline" or "async".`;
  }
  if (typeof subscriber.handle !== 'function') {
    return `Handler for ${eventLabel(subscriber.contract.name, subscriber.contract.version)} registered by ${subscriber.moduleId} must register a handler function.`;
  }
  const policyProblem = validatePolicy(subscriber);
  if (policyProblem !== null) {
    return policyProblem;
  }
  return null;
}

function validatePolicy(subscriber: EventSubscribeRegistration): string | null {
  const permission = subscriber.permission;
  const systemPolicy = subscriber.systemPolicy;
  const hasPermission = permission !== undefined;
  const hasPolicy = systemPolicy !== undefined;
  const label = `Handler for ${eventLabel(subscriber.contract.name, subscriber.contract.version)} registered by ${subscriber.moduleId}`;
  if (hasPermission && hasPolicy) {
    return `${label} must name a permission or a systemPolicy, not both.`;
  }
  if (!hasPermission && !hasPolicy) {
    return `${label} must name a permission or a systemPolicy.`;
  }
  if (hasPermission) {
    if (permission === undefined || !isPermissionId(permission)) {
      return `${label} permission ${JSON.stringify(permission)} is not a permission id.`;
    }
    return null;
  }
  if (systemPolicy === undefined || !isOperation(systemPolicy)) {
    return `${label} systemPolicy must be a non-empty name without whitespace.`;
  }
  return null;
}

function validateContract(contract: EventContract): string | null {
  if (!isModuleId(contract.moduleId)) {
    return `Event producer ${JSON.stringify(contract.moduleId)} is not a module id.`;
  }
  if (
    typeof contract.name !== 'string' ||
    !isEventNameForModule(contract.moduleId, contract.name)
  ) {
    return `Event name ${JSON.stringify(contract.name)} must be a dotted name starting with "${contract.moduleId}."`;
  }
  if (!Number.isInteger(contract.version) || contract.version < 1) {
    return `Event ${contract.name} version must be an integer greater than or equal to 1.`;
  }
  if (
    !(EVENT_SENSITIVITIES as readonly string[]).includes(contract.sensitivity)
  ) {
    return `Event ${eventLabel(contract.name, contract.version)} sensitivity is not supported.`;
  }
  if (!isIdempotencyKey(contract.idempotency)) {
    return `Event ${eventLabel(contract.name, contract.version)} idempotency ${JSON.stringify(contract.idempotency)} must be a key subscribers can store.`;
  }
  try {
    compilePayloadSchema(contract);
  } catch (error: unknown) {
    if (error instanceof EventSchemaError) {
      return error.message;
    }
    throw error;
  }
  return null;
}

function isOperation(value: string | undefined): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= OPERATION_MAX &&
    value.trim() === value &&
    !/\s/.test(value)
  );
}

function moduleIdFromHandlerKey(key: string): string {
  const index = key.indexOf(':');
  if (index <= 0) {
    throw new EventRegistrationError(`Event handler key "${key}" is invalid.`);
  }
  return key.slice(0, index);
}

export function isDeliveryMode(value: string): value is EventDeliveryMode {
  return value === 'inline' || value === 'async';
}
