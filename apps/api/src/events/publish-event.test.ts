import {
  SHOPPING_ITEM_PURCHASED_EVENT,
  parseModuleManifest,
  type ModuleManifest,
} from '@vita/contracts';
import { describe, expect, it } from 'vitest';
import { AuthorizationService } from '../authorization/authorization.service.js';
import type { HouseholdAccess } from '../authorization/household-access.js';
import type { ModuleAccess } from '../authorization/module-access.js';
import { OpenHouseholdPolicy } from '../authorization/open-household-policy.js';
import { publishEvent } from './deliver-event.js';
import { EventPayloadError } from './event-errors.js';
import { bindEvents } from './event-registration.js';
import { MemoryIdempotencyStore, receiptKey } from './idempotency-store.js';
import type { EventJobData } from './event-job-data.js';
import type {
  EventPrincipal,
  EventSubscribeRegistration,
} from './event-types.js';

const purchased = SHOPPING_ITEM_PURCHASED_EVENT;
const USER = 'user-1';
const HOUSEHOLD = 'household-1';

describe('publishEvent', () => {
  it('publishes a versioned event to a subscriber declared on the manifest', async () => {
    const seen: unknown[] = [];
    const subscriber = handler(async (payload) => {
      seen.push(payload);
    });
    const result = await publishEvent({
      bound: bus([subscriber]),
      request: publication(purchasedPayload()),
      authorize: authorizer({ enabled: true, member: true }),
      store: new MemoryIdempotencyStore(),
      enqueue: unusedEnqueue,
    });

    expect(result.idempotencyKey).toBe('event-1');
    expect(result.deliveries).toEqual([
      {
        moduleId: 'pantry',
        delivery: 'inline',
        outcome: 'ran',
        reason: null,
        jobId: null,
      },
    ]);
    expect(seen).toEqual([purchasedPayload()]);
  });

  it('runs a subscriber effect once when the same event is delivered twice', async () => {
    let effects = 0;
    const subscriber = handler(async () => {
      effects += 1;
    });
    const store = new MemoryIdempotencyStore();
    const bound = bus([subscriber]);
    const first = await publishEvent({
      bound,
      request: publication(purchasedPayload()),
      authorize: authorizer({ enabled: true, member: true }),
      store,
      enqueue: unusedEnqueue,
    });
    const second = await publishEvent({
      bound,
      request: publication(purchasedPayload()),
      authorize: authorizer({ enabled: true, member: true }),
      store,
      enqueue: unusedEnqueue,
    });

    expect(effects).toBe(1);
    expect(first.deliveries[0]?.outcome).toBe('ran');
    expect(second.deliveries[0]?.outcome).toBe('skipped');
    expect(
      store.receipt(
        receiptKey({
          subscriberModuleId: 'pantry',
          eventName: purchased.name,
          eventVersion: purchased.version,
          idempotencyKey: 'event-1',
          householdId: HOUSEHOLD,
          operation: 'pantry.restock',
          principalUserId: USER,
          systemIdentity: null,
        }),
      ),
    ).toMatchObject({
      householdId: HOUSEHOLD,
      operation: 'pantry.restock',
      principalUserId: USER,
      idempotencyKey: 'event-1',
    });
  });

  it('retries a failing handler and still applies the effect once', async () => {
    let attempts = 0;
    let effects = 0;
    const subscriber = handler(async () => {
      attempts += 1;
      if (attempts === 1) {
        throw new Error('restock failed');
      }
      effects += 1;
    });

    const result = await publishEvent({
      bound: bus([subscriber]),
      request: publication(purchasedPayload()),
      authorize: authorizer({ enabled: true, member: true }),
      store: new MemoryIdempotencyStore(),
      enqueue: unusedEnqueue,
    });

    expect(result.deliveries[0]?.outcome).toBe('ran');
    expect(attempts).toBe(2);
    expect(effects).toBe(1);
  });

  it('does not act when the subscriber is not a household member', async () => {
    let effects = 0;
    const result = await publishEvent({
      bound: bus([
        handler(async () => {
          effects += 1;
        }),
      ]),
      request: publication(purchasedPayload()),
      authorize: authorizer({ enabled: true, member: false }),
      store: new MemoryIdempotencyStore(),
      enqueue: unusedEnqueue,
    });

    expect(effects).toBe(0);
    expect(result.deliveries[0]).toMatchObject({
      outcome: 'denied',
      reason: 'An active household membership is required.',
    });
  });

  it('does not act when the subscriber module is disabled', async () => {
    let effects = 0;
    const store = new MemoryIdempotencyStore();
    const denied = await publishEvent({
      bound: bus([
        handler(async () => {
          effects += 1;
        }),
      ]),
      request: publication(purchasedPayload()),
      authorize: authorizer({ enabled: false, member: true }),
      store,
      enqueue: unusedEnqueue,
    });

    expect(effects).toBe(0);
    expect(denied.deliveries[0]).toMatchObject({
      outcome: 'denied',
      reason: 'Module pantry is disabled.',
    });

    const allowed = await publishEvent({
      bound: bus([
        handler(async () => {
          effects += 1;
        }),
      ]),
      request: publication(purchasedPayload()),
      authorize: authorizer({ enabled: true, member: true }),
      store,
      enqueue: unusedEnqueue,
    });

    expect(effects).toBe(1);
    expect(allowed.deliveries[0]?.outcome).toBe('ran');
  });

  it('lets a named system policy run without a user permission', async () => {
    let effects = 0;
    const subscriber: EventSubscribeRegistration = {
      ...handler(async () => {
        effects += 1;
      }),
      permission: undefined,
      systemPolicy: 'pantry.restock',
    };
    let checks = 0;
    const result = await publishEvent({
      bound: bus([subscriber]),
      request: publication(purchasedPayload()),
      authorize: {
        authorizeSubscriber() {
          checks += 1;
          throw new Error('system policy must not ask AuthorizationService');
        },
      },
      store: new MemoryIdempotencyStore(),
      enqueue: unusedEnqueue,
    });

    expect(checks).toBe(0);
    expect(effects).toBe(1);
    expect(result.deliveries[0]?.outcome).toBe('ran');
  });

  it('rejects a payload that includes fields outside the contract', async () => {
    let effects = 0;
    const promise = publishEvent({
      bound: bus([
        handler(async () => {
          effects += 1;
        }),
      ]),
      request: publication({ ...purchasedPayload(), note: 'private list' }),
      authorize: authorizer({ enabled: true, member: true }),
      store: new MemoryIdempotencyStore(),
      enqueue: unusedEnqueue,
    });

    await expect(promise).rejects.toBeInstanceOf(EventPayloadError);
    await expect(promise).rejects.toThrow(
      'Event shopping.item.purchased version 1 payload includes fields outside the contract: note.',
    );
    expect(effects).toBe(0);
  });

  it('queues async delivery with the principal, household, operation, and idempotency key', async () => {
    const queued: EventJobData[] = [];
    const subscriber = handler(async () => undefined, 'async');
    const result = await publishEvent({
      bound: bus([subscriber]),
      request: publication(purchasedPayload()),
      authorize: authorizer({ enabled: true, member: true }),
      store: new MemoryIdempotencyStore(),
      enqueue: async (data) => {
        queued.push(data);
        return 'job-1';
      },
    });

    expect(result.deliveries[0]).toMatchObject({
      outcome: 'queued',
      jobId: 'job-1',
    });
    expect(queued[0]).toMatchObject({
      eventName: purchased.name,
      eventVersion: 1,
      subscriberModuleId: 'pantry',
      operation: 'pantry.restock',
      idempotencyKey: 'event-1',
      permission: 'pantry:write',
      systemPolicy: null,
      principal: {
        kind: 'user',
        userId: USER,
        householdId: HOUSEHOLD,
      },
    });
  });
});

function bus(subscribers: readonly EventSubscribeRegistration[]) {
  return bindEvents(
    [
      manifest('shopping', ['shopping:write'], {
        publishes: [purchased],
        subscribes: [],
      }),
      manifest('pantry', ['pantry:write'], {
        publishes: [],
        subscribes: [purchased],
      }),
    ],
    [{ moduleId: 'shopping', contract: purchased }],
    subscribers,
  );
}

function handler(
  handle: (payload: Readonly<Record<string, unknown>>) => Promise<void>,
  delivery: 'inline' | 'async' = 'inline',
): EventSubscribeRegistration {
  return {
    moduleId: 'pantry',
    contract: purchased,
    operation: 'pantry.restock',
    permission: 'pantry:write',
    delivery,
    handle: (context) => handle(context.payload),
  };
}

function publication(payload: unknown) {
  return {
    moduleId: 'shopping' as const,
    name: purchased.name,
    version: purchased.version,
    payload,
    principal: {
      kind: 'user',
      userId: USER,
      householdId: HOUSEHOLD,
    } satisfies EventPrincipal,
  };
}

function purchasedPayload(): Record<string, unknown> {
  return {
    eventId: 'event-1',
    householdId: HOUSEHOLD,
    actorUserId: USER,
    shoppingItemId: 'item-1',
    foodId: null,
    name: 'Oats',
    quantity: 2,
    unit: 'kg',
    locationId: null,
    sourceModule: 'shopping',
    restockRequested: true,
    expiryDate: null,
  };
}

function manifest(
  id: string,
  permissions: string[],
  events: ModuleManifest['events'],
): ModuleManifest {
  return parseModuleManifest(
    {
      id,
      name: id,
      description: 'Fixture module.',
      version: '0.1.0',
      platformVersion: '1',
      defaultEnabled: true,
      permissions,
      events,
    },
    id,
  );
}

function authorizer(options: {
  enabled: boolean;
  member: boolean;
}): AuthorizationService {
  const modules: ModuleAccess = {
    async describe(moduleId: string) {
      if (moduleId !== 'pantry') {
        return { registered: false, enabled: false, permissions: [] };
      }
      return {
        registered: true,
        enabled: options.enabled,
        permissions: ['pantry:write'],
      };
    },
  };
  const members: HouseholdAccess = {
    async isActiveMember(userId, householdId) {
      return options.member && userId === USER && householdId === HOUSEHOLD;
    },
  };
  return new AuthorizationService(
    modules,
    members,
    new OpenHouseholdPolicy({
      canSee() {
        return Promise.resolve(false);
      },
    }),
  );
}

function unusedEnqueue(): Promise<string> {
  return Promise.reject(new Error('inline delivery must not enqueue'));
}
