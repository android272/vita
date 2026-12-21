import { Inject, Injectable } from '@nestjs/common';
import { AuthorizationService } from '../authorization/authorization.service.js';
import { runQueuedEvent } from './event-job.js';
import type { EventJobResult } from './event-job-data.js';
import { EventRegistry } from './event-registry.service.js';
import {
  IDEMPOTENCY_STORE,
  type IdempotencyStore,
} from './idempotency-store.js';

@Injectable()
export class EventDeliveryService {
  constructor(
    private readonly registry: EventRegistry,
    private readonly authorization: AuthorizationService,
    @Inject(IDEMPOTENCY_STORE) private readonly store: IdempotencyStore,
  ) {}

  runJob(data: unknown, attempt: number): Promise<EventJobResult> {
    return runQueuedEvent(data, {
      bound: this.registry.requireBound(),
      authorize: this.authorization,
      store: this.store,
      attempt,
    });
  }
}
