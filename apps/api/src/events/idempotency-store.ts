import { deliveryKey, type EventDeliveryReceipt } from './event-types.js';

export const IDEMPOTENCY_STORE = Symbol('IDEMPOTENCY_STORE');

/**
 * Process-local receipt of a completed subscriber effect.
 * Redis holds the queue only. A restart can deliver again; the key still
 * collapses duplicates inside this process, including BullMQ retries.
 */
export interface IdempotencyStore {
  runOnce(
    key: string,
    receipt: EventDeliveryReceipt,
    effect: () => Promise<void>,
  ): Promise<'ran' | 'skipped'>;
  receipt(key: string): EventDeliveryReceipt | undefined;
}

export function receiptKey(receipt: EventDeliveryReceipt): string {
  return deliveryKey({
    subscriberModuleId: receipt.subscriberModuleId,
    eventName: receipt.eventName,
    eventVersion: receipt.eventVersion,
    idempotencyKey: receipt.idempotencyKey,
  });
}

export class MemoryIdempotencyStore implements IdempotencyStore {
  private readonly completed = new Map<string, EventDeliveryReceipt>();
  private readonly tails = new Map<string, Promise<void>>();

  async runOnce(
    key: string,
    receipt: EventDeliveryReceipt,
    effect: () => Promise<void>,
  ): Promise<'ran' | 'skipped'> {
    return this.exclusive(key, async () => {
      if (this.completed.has(key)) {
        return 'skipped';
      }
      await effect();
      this.completed.set(key, receipt);
      return 'ran';
    });
  }

  receipt(key: string): EventDeliveryReceipt | undefined {
    return this.completed.get(key);
  }

  /**
   * One delivery of a key at a time. The receipt is stored only after the
   * effect resolves, so a thrown attempt can be retried.
   */
  private async exclusive<T>(
    key: string,
    action: () => Promise<T>,
  ): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve();
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(
      () => gate,
      () => gate,
    );
    this.tails.set(key, tail);
    try {
      await previous.catch(() => undefined);
      return await action();
    } finally {
      release();
      if (this.tails.get(key) === tail) {
        this.tails.delete(key);
      }
    }
  }
}
