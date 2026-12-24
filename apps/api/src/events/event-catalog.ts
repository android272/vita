import { Injectable } from '@nestjs/common';
import type { ModuleManifest } from '@vita/contracts';
import {
  sampleEventPublishers,
  sampleEventSubscribers,
} from '../modules/sample/sample.events.js';
import { pantryEventSubscribers } from '../modules/pantry/pantry.events.js';
import { SHOPPING_EVENT_PUBLISHERS } from '../modules/shopping/shopping.events.js';
import {
  loadMonorepoModules,
  repoRootFromModule,
} from '../registry/load-modules.js';
import type {
  EventPublishRegistration,
  EventSubscribeRegistration,
} from './event-types.js';

export const EVENT_CATALOG = Symbol('EVENT_CATALOG');

export interface EventCatalog {
  manifests(): readonly ModuleManifest[];
  publishers(): readonly EventPublishRegistration[];
  subscribers(): readonly EventSubscribeRegistration[];
}

/**
 * Composition root for event handlers.
 * Adding a module's events means exporting its registrations and listing
 * them here. The bus does not branch on module id.
 * Sample registers its own publisher and subscriber beside that list.
 */
export const EVENT_PUBLISHERS: readonly EventPublishRegistration[] = [
  ...SHOPPING_EVENT_PUBLISHERS,
  ...sampleEventPublishers(),
];

export const EVENT_SUBSCRIBERS: readonly EventSubscribeRegistration[] = [
  ...pantryEventSubscribers(),
  ...sampleEventSubscribers(),
];

@Injectable()
export class MonorepoEventCatalog implements EventCatalog {
  manifests(): readonly ModuleManifest[] {
    return loadMonorepoModules(repoRootFromModule(import.meta.url));
  }

  publishers(): readonly EventPublishRegistration[] {
    return EVENT_PUBLISHERS;
  }

  subscribers(): readonly EventSubscribeRegistration[] {
    return EVENT_SUBSCRIBERS;
  }
}
