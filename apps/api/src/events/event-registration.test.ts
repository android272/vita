import {
  SHOPPING_ITEM_PURCHASED_EVENT,
  parseModuleManifest,
  type EventContract,
  type ModuleManifest,
} from '@vita/contracts';
import { describe, expect, it } from 'vitest';
import { EventRegistrationError } from './event-errors.js';
import { EVENT_PUBLISHERS, EVENT_SUBSCRIBERS } from './event-catalog.js';
import { bindEvents } from './event-registration.js';
import { EventRegistry } from './event-registry.service.js';
import type { EventSubscribeRegistration } from './event-types.js';
import {
  loadMonorepoModules,
  repoRootFromModule,
} from '../registry/load-modules.js';

const purchased = SHOPPING_ITEM_PURCHASED_EVENT;

describe('bindEvents', () => {
  it('binds a publisher and a subscriber declared on their manifests', () => {
    const handler = subscribe();
    const bound = bindEvents(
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
      [handler],
    );

    expect(
      bound.requirePublisher('shopping', purchased.name, purchased.version)
        .moduleId,
    ).toBe('shopping');
    expect(bound.subscribersFor(purchased.name, purchased.version)).toEqual([
      handler,
    ]);
  });

  it('fails when a declared event has no handler', () => {
    expect(() =>
      bindEvents(
        [
          manifest('shopping', ['shopping:write'], {
            publishes: [purchased],
            subscribes: [],
          }),
        ],
        [],
        [],
      ),
    ).toThrow(EventRegistrationError);
    expect(() =>
      bindEvents(
        [
          manifest('shopping', ['shopping:write'], {
            publishes: [purchased],
            subscribes: [],
          }),
        ],
        [],
        [],
      ),
    ).toThrow(/events\.publishes but has no handler/);

    expect(() =>
      bindEvents(
        [
          manifest('pantry', ['pantry:write'], {
            publishes: [],
            subscribes: [purchased],
          }),
        ],
        [],
        [],
      ),
    ).toThrow(/events\.subscribes but has no handler/);
  });

  it('fails when a handler has no manifest declaration', () => {
    expect(() =>
      bindEvents(
        [
          manifest('shopping', ['shopping:write'], {
            publishes: [],
            subscribes: [],
          }),
        ],
        [{ moduleId: 'shopping', contract: purchased }],
        [],
      ),
    ).toThrow(/no matching events\.publishes declaration/);

    expect(() =>
      bindEvents(
        [
          manifest('pantry', ['pantry:write'], {
            publishes: [],
            subscribes: [],
          }),
        ],
        [],
        [subscribe()],
      ),
    ).toThrow(/no matching events\.subscribes declaration/);
  });

  it('fails when the registered contract does not match the manifest', () => {
    const declared: EventContract = {
      ...purchased,
      payloadSchema: { ...purchased.payloadSchema, note: 'string' },
    };

    expect(() =>
      bindEvents(
        [
          manifest('shopping', ['shopping:write'], {
            publishes: [declared],
            subscribes: [],
          }),
        ],
        [{ moduleId: 'shopping', contract: purchased }],
        [],
      ),
    ).toThrow(/does not match the manifest declaration \(payloadSchema\)/);
  });

  it('fails startup from the registry when declarations and handlers disagree', () => {
    const registry = new EventRegistry({
      manifests: () => [
        manifest('pantry', ['pantry:write'], {
          publishes: [],
          subscribes: [purchased],
        }),
      ],
      publishers: () => [],
      subscribers: () => [],
    });

    expect(() => registry.onModuleInit()).toThrow(EventRegistrationError);
    expect(() => registry.onModuleInit()).toThrow(/has no handler/);
  });

  it('binds the shopping publication shipped in the monorepo', () => {
    const bound = bindEvents(
      loadMonorepoModules(repoRootFromModule(import.meta.url)),
      EVENT_PUBLISHERS,
      EVENT_SUBSCRIBERS,
    );

    expect(
      bound.requirePublisher('shopping', purchased.name, 1).contract,
    ).toEqual(purchased);
    expect(
      bound.subscribersFor(purchased.name, 1).map((entry) => entry.moduleId),
    ).toEqual(['pantry']);
    expect(
      bound
        .subscribersFor('shopping.item.unpurchased', 1)
        .map((entry) => entry.moduleId),
    ).toEqual(['pantry']);
    expect(
      bound
        .subscribersFor('sample.note.saved', 1)
        .map((entry) => entry.moduleId),
    ).toEqual(['sample']);
  });
});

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

function subscribe(): EventSubscribeRegistration {
  return {
    moduleId: 'pantry',
    contract: purchased,
    operation: 'pantry.restock',
    permission: 'pantry:write',
    delivery: 'inline',
    handle: () => Promise.resolve(),
  };
}
