import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { EventBus } from './event-bus.service.js';
import { EVENT_CATALOG, MonorepoEventCatalog } from './event-catalog.js';
import { EventDeliveryService } from './event-delivery.service.js';
import { EventQueueService } from './event-queue.service.js';
import { EventRegistry } from './event-registry.service.js';
import {
  IDEMPOTENCY_STORE,
  MemoryIdempotencyStore,
} from './idempotency-store.js';

@Module({
  imports: [AuthorizationModule],
  providers: [
    MonorepoEventCatalog,
    {
      provide: EVENT_CATALOG,
      useExisting: MonorepoEventCatalog,
    },
    EventRegistry,
    MemoryIdempotencyStore,
    {
      provide: IDEMPOTENCY_STORE,
      useExisting: MemoryIdempotencyStore,
    },
    EventDeliveryService,
    EventQueueService,
    EventBus,
  ],
  exports: [EventBus, EventQueueService],
})
export class EventsModule {}
