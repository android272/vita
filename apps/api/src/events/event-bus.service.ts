import { Inject, Injectable, Logger } from '@nestjs/common';
import { AuthorizationService } from '../authorization/authorization.service.js';
import { publishEvent } from './deliver-event.js';
import { EventQueueService } from './event-queue.service.js';
import { EventRegistry } from './event-registry.service.js';
import type { PublishEventRequest, PublishEventResult } from './event-types.js';
import {
  IDEMPOTENCY_STORE,
  type IdempotencyStore,
} from './idempotency-store.js';

@Injectable()
export class EventBus {
  private readonly logger = new Logger(EventBus.name);

  constructor(
    private readonly registry: EventRegistry,
    private readonly authorization: AuthorizationService,
    @Inject(IDEMPOTENCY_STORE) private readonly store: IdempotencyStore,
    private readonly queue: EventQueueService,
  ) {}

  publish(request: PublishEventRequest): Promise<PublishEventResult> {
    return publishEvent({
      bound: this.registry.requireBound(),
      request,
      authorize: this.authorization,
      store: this.store,
      enqueue: (data) => this.queue.enqueue(data),
      onDenied: (message) => {
        this.logger.warn(message);
      },
    });
  }
}
