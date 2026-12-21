import { Injectable } from '@nestjs/common';
import type { ModuleManifest } from '@vita/contracts';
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
 * Pantry's `shopping.item.purchased` subscriber lands with issue #36.
 */
export const EVENT_PUBLISHERS: readonly EventPublishRegistration[] = [
  ...SHOPPING_EVENT_PUBLISHERS,
];

export const EVENT_SUBSCRIBERS: readonly EventSubscribeRegistration[] = [];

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
