import {
  SHOPPING_ITEM_PURCHASED_EVENT,
  parseModuleManifest,
  type ModuleManifest,
} from '@vita/contracts';
import { describe, expect, it } from 'vitest';
import { AuthorizationService } from '../authorization/authorization.service.js';
import { OpenHouseholdPolicy } from '../authorization/open-household-policy.js';
import { EventJobError } from './event-errors.js';
import { runQueuedEvent } from './event-job.js';
import { parseEventJobData, toEventJobData } from './event-job-data.js';
import { bindEvents } from './event-registration.js';
import { MemoryIdempotencyStore } from './idempotency-store.js';
import type { EventSubscribeRegistration } from './event-types.js';

const purchased = SHOPPING_ITEM_PURCHASED_EVENT;

describe('event jobs', () => {
  it('rejects job fields outside the contract', () => {
    const data = {
      ...sampleJob(),
      note: 'secret',
    };

    expect(() => parseEventJobData(data)).toThrow(EventJobError);
    expect(() => parseEventJobData(data)).toThrow(
      /Event job includes fields outside the contract: note/,
    );
  });

  it('does not act when permission fails at run time', async () => {
    let effects = 0;
    const subscriber = restock(async () => {
      effects += 1;
    });
    const data = toEventJobData(subscriber, {
      name: purchased.name,
      version: purchased.version,
      producerModuleId: 'shopping',
      payload: samplePayload(),
      idempotencyKey: 'event-1',
      principal: {
        kind: 'user',
        userId: 'user-1',
        householdId: 'household-1',
      },
    });

    const result = await runQueuedEvent(data, {
      bound: bound(subscriber),
      authorize: authorizer(false),
      store: new MemoryIdempotencyStore(),
      attempt: 1,
    });

    expect(effects).toBe(0);
    expect(result).toEqual({
      outcome: 'denied',
      reason: 'Module pantry is disabled.',
    });
  });

  it('runs the effect once when the same job is delivered twice', async () => {
    let effects = 0;
    const subscriber = restock(async () => {
      effects += 1;
    });
    const store = new MemoryIdempotencyStore();
    const data = toEventJobData(subscriber, {
      name: purchased.name,
      version: purchased.version,
      producerModuleId: 'shopping',
      payload: samplePayload(),
      idempotencyKey: 'event-1',
      principal: {
        kind: 'user',
        userId: 'user-1',
        householdId: 'household-1',
      },
    });
    const input = {
      bound: bound(subscriber),
      authorize: authorizer(true),
      store,
      attempt: 1,
    };

    const first = await runQueuedEvent(data, input);
    const second = await runQueuedEvent(data, input);

    expect(first.outcome).toBe('ran');
    expect(second.outcome).toBe('skipped');
    expect(effects).toBe(1);
  });

  it('rejects a payload field outside the event contract at run time', async () => {
    const subscriber = restock(async () => undefined);
    const data = toEventJobData(subscriber, {
      name: purchased.name,
      version: purchased.version,
      producerModuleId: 'shopping',
      payload: { ...samplePayload(), note: 'private' },
      idempotencyKey: 'event-1',
      principal: {
        kind: 'user',
        userId: 'user-1',
        householdId: 'household-1',
      },
    });

    await expect(
      runQueuedEvent(data, {
        bound: bound(subscriber),
        authorize: authorizer(true),
        store: new MemoryIdempotencyStore(),
        attempt: 1,
      }),
    ).rejects.toThrow(/includes fields outside the contract: note/);
  });
});

function sampleJob(): Record<string, unknown> {
  return {
    eventName: purchased.name,
    eventVersion: 1,
    producerModuleId: 'shopping',
    subscriberModuleId: 'pantry',
    operation: 'pantry.restock',
    idempotencyKey: 'event-1',
    payload: samplePayload(),
    principal: {
      kind: 'user',
      userId: 'user-1',
      householdId: 'household-1',
    },
    permission: 'pantry:write',
    systemPolicy: null,
  };
}

function samplePayload(): Record<string, string | number | boolean | null> {
  return {
    eventId: 'event-1',
    householdId: 'household-1',
    actorUserId: 'user-1',
    shoppingItemId: 'item-1',
    foodId: null,
    name: 'Oats',
    quantity: 1,
    unit: 'kg',
    locationId: null,
    sourceModule: 'shopping',
    restockRequested: false,
    expiryDate: null,
  };
}

function restock(handle: () => Promise<void>): EventSubscribeRegistration {
  return {
    moduleId: 'pantry',
    contract: purchased,
    operation: 'pantry.restock',
    permission: 'pantry:write',
    delivery: 'async',
    handle,
  };
}

function bound(subscriber: EventSubscribeRegistration) {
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
    [subscriber],
  );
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

function authorizer(enabled: boolean): AuthorizationService {
  return new AuthorizationService(
    {
      async describe(moduleId: string) {
        if (moduleId !== 'pantry') {
          return { registered: false, enabled: false, permissions: [] };
        }
        return {
          registered: true,
          enabled,
          permissions: ['pantry:write'],
        };
      },
    },
    {
      async isActiveMember() {
        return true;
      },
    },
    new OpenHouseholdPolicy({
      canSee() {
        return Promise.resolve(false);
      },
    }),
  );
}
