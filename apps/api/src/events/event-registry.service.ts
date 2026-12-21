import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { EventRegistrationError } from './event-errors.js';
import { bindEvents, type BoundEvents } from './event-registration.js';
import { EVENT_CATALOG, type EventCatalog } from './event-catalog.js';

@Injectable()
export class EventRegistry implements OnModuleInit {
  private bound: BoundEvents | undefined;

  constructor(@Inject(EVENT_CATALOG) private readonly catalog: EventCatalog) {}

  onModuleInit(): void {
    this.bound = bindEvents(
      this.catalog.manifests(),
      this.catalog.publishers(),
      this.catalog.subscribers(),
    );
  }

  requireBound(): BoundEvents {
    if (this.bound === undefined) {
      throw new EventRegistrationError('Event registry is not started.');
    }
    return this.bound;
  }
}
