import { Test, type TestingModule } from '@nestjs/testing';
import { Queue } from 'bullmq';
import {
  SHOPPING_ITEM_PURCHASED_EVENT,
  parseModuleManifest,
} from '@vita/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthorizationService } from '../src/authorization/authorization.service.js';
import { OpenHouseholdPolicy } from '../src/authorization/open-household-policy.js';
import { publishEvent } from '../src/events/deliver-event.js';
import { EventDeliveryService } from '../src/events/event-delivery.service.js';
import { toEventJobData } from '../src/events/event-job-data.js';
import { runQueuedEvent } from '../src/events/event-job.js';
import { EventQueueService } from '../src/events/event-queue.service.js';
import { bindEvents } from '../src/events/event-registration.js';
import { MemoryIdempotencyStore } from '../src/events/idempotency-store.js';
import {
  EVENT_QUEUE_NAME,
  type EventSubscribeRegistration,
} from '../src/events/event-types.js';
import { QUEUE_PREFIX } from '../src/jobs/example-job.js';
import { readRedisConnection } from '../src/jobs/redis-config.js';
import { redisErrorMessage } from '../src/jobs/redis-error.js';
import { pingRedis, toQueueConnection } from '../src/jobs/redis-ping.js';

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the job tests.',
  );
}

const purchased = SHOPPING_ITEM_PURCHASED_EVENT;
const USER = 'user-1';
const HOUSEHOLD = 'household-1';

describe('event job delivery', () => {
  let moduleRef: TestingModule;
  let queue: EventQueueService;
  let enabled = true;
  let failuresLeft = 0;
  let calls = 0;
  let effects = 0;
  const store = new MemoryIdempotencyStore();
  const subscriber: EventSubscribeRegistration = {
    moduleId: 'pantry',
    contract: purchased,
    operation: 'pantry.restock',
    permission: 'pantry:write',
    delivery: 'async',
    handle: () => {
      calls += 1;
      if (failuresLeft > 0) {
        failuresLeft -= 1;
        return Promise.reject(new Error('restock failed'));
      }
      effects += 1;
      return Promise.resolve();
    },
  };
  const bound = bindEvents(
    [
      parseModuleManifest(
        {
          id: 'shopping',
          name: 'Shopping',
          description: 'Fixture.',
          version: '0.1.0',
          platformVersion: '1',
          defaultEnabled: true,
          permissions: ['shopping:write'],
          events: { publishes: [purchased], subscribes: [] },
        },
        'shopping',
      ),
      parseModuleManifest(
        {
          id: 'pantry',
          name: 'Pantry',
          description: 'Fixture.',
          version: '0.1.0',
          platformVersion: '1',
          defaultEnabled: true,
          permissions: ['pantry:write'],
          events: { publishes: [], subscribes: [purchased] },
        },
        'pantry',
      ),
    ],
    [{ moduleId: 'shopping', contract: purchased }],
    [subscriber],
  );
  const authorize = new AuthorizationService(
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

  beforeAll(async () => {
    try {
      await pingRedis(readRedisConnection());
    } catch (error: unknown) {
      throw new Error(redisErrorMessage(error), { cause: error });
    }
    await discardEventQueue();

    const delivery: Pick<EventDeliveryService, 'runJob'> = {
      runJob: (data, attempt) =>
        runQueuedEvent(data, {
          bound,
          authorize,
          store,
          attempt,
        }),
    };
    moduleRef = await Test.createTestingModule({
      providers: [
        EventQueueService,
        { provide: EventDeliveryService, useValue: delivery },
      ],
    }).compile();
    await moduleRef.init();
    queue = moduleRef.get(EventQueueService);
  });

  afterAll(async () => {
    if (moduleRef === undefined) {
      return;
    }
    await moduleRef.close();
  });

  it('retries a failed attempt and skips a second delivery of the same key', async () => {
    failuresLeft = 1;
    calls = 0;
    effects = 0;
    enabled = true;

    const first = await publishEvent({
      bound,
      request: publication('event-retry'),
      authorize,
      store,
      enqueue: (data) => queue.enqueue(data),
    });
    const firstId = requireJobId(first.deliveries[0]?.jobId);
    const firstResult = await queue.waitForEventJob(firstId);

    const second = await publishEvent({
      bound,
      request: publication('event-retry'),
      authorize,
      store,
      enqueue: (data) => queue.enqueue(data),
    });
    const secondId = requireJobId(second.deliveries[0]?.jobId);
    const secondResult = await queue.waitForEventJob(secondId);

    expect(firstResult).toEqual({ outcome: 'ran', reason: null });
    expect(secondResult).toEqual({ outcome: 'skipped', reason: null });
    expect(effects).toBe(1);
    expect(calls).toBe(2);
  });

  it('does not run the handler when the module is disabled at run time', async () => {
    calls = 0;
    effects = 0;
    enabled = false;
    const data = toEventJobData(subscriber, {
      name: purchased.name,
      version: purchased.version,
      producerModuleId: 'shopping',
      idempotencyKey: 'event-disabled',
      principal: {
        kind: 'user',
        userId: USER,
        householdId: HOUSEHOLD,
      },
      payload: payload('event-disabled'),
    });

    const jobId = await queue.enqueue(data);
    const result = await queue.waitForEventJob(jobId);

    expect(result).toEqual({
      outcome: 'denied',
      reason: 'Module pantry is disabled.',
    });
    expect(calls).toBe(0);
    expect(effects).toBe(0);
  });

  it('fails a job whose payload has a field outside the contract', async () => {
    enabled = true;
    const data = toEventJobData(subscriber, {
      name: purchased.name,
      version: purchased.version,
      producerModuleId: 'shopping',
      idempotencyKey: 'event-extra',
      principal: {
        kind: 'user',
        userId: USER,
        householdId: HOUSEHOLD,
      },
      payload: { ...payload('event-extra'), note: 'private' },
    });

    const jobId = await queue.enqueue(data);

    await expect(queue.waitForEventJob(jobId)).rejects.toThrow(
      /includes fields outside the contract: note/,
    );
  });
});

function publication(eventId: string) {
  return {
    moduleId: 'shopping' as const,
    name: purchased.name,
    version: purchased.version,
    payload: payload(eventId),
    principal: {
      kind: 'user' as const,
      userId: USER,
      householdId: HOUSEHOLD,
    },
  };
}

function payload(
  eventId: string,
): Record<string, string | number | boolean | null> {
  return {
    eventId,
    householdId: HOUSEHOLD,
    actorUserId: USER,
    shoppingItemId: 'item-1',
    foodId: null,
    name: 'Oats',
    quantity: 1,
    unit: 'kg',
    locationId: null,
    sourceModule: 'shopping',
    restockRequested: true,
    expiryDate: null,
  };
}

function requireJobId(jobId: string | null | undefined): string {
  if (jobId === null || jobId === undefined || jobId === '') {
    throw new Error('Event job was queued without an id.');
  }
  return jobId;
}

async function discardEventQueue(): Promise<void> {
  const events = new Queue(EVENT_QUEUE_NAME, {
    connection: toQueueConnection(readRedisConnection(), {
      connectionName: 'vita-events-test-reset',
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
    }),
    prefix: QUEUE_PREFIX,
  });
  try {
    await events.obliterate({ force: true });
  } finally {
    await events.close();
  }
}
