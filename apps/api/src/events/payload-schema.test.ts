import {
  SHOPPING_ITEM_PURCHASED_EVENT,
  type EventContract,
} from '@vita/contracts';
import { describe, expect, it } from 'vitest';
import { EventPayloadError, EventSchemaError } from './event-errors.js';
import { readIdempotencyKey, validateEventPayload } from './payload-schema.js';

const saved: EventContract = {
  name: 'recipes.saved',
  version: 1,
  moduleId: 'recipes',
  payloadSchema: { recipeId: 'string', eventId: 'string' },
  sensitivity: 'identifiers-only',
  idempotency: 'eventId',
};

describe('validateEventPayload', () => {
  it('rejects fields outside the contract schema', () => {
    expect(() =>
      validateEventPayload(saved, {
        eventId: 'event-1',
        recipeId: 'recipe-1',
        note: 'private',
      }),
    ).toThrow(EventPayloadError);
    expect(() =>
      validateEventPayload(saved, {
        eventId: 'event-1',
        recipeId: 'recipe-1',
        note: 'private',
      }),
    ).toThrow(
      'Event recipes.saved version 1 payload includes fields outside the contract: note.',
    );
  });

  it('rejects an extra field on shopping.item.purchased', () => {
    expect(() =>
      validateEventPayload(SHOPPING_ITEM_PURCHASED_EVENT, {
        ...purchased(),
        symptoms: 'hidden',
      }),
    ).toThrow(
      /shopping\.item\.purchased version 1 payload includes fields outside the contract: symptoms/,
    );
  });

  it('rejects a missing field and a wrong type', () => {
    expect(() => validateEventPayload(saved, { eventId: 'event-1' })).toThrow(
      /is missing "recipeId"/,
    );

    expect(() =>
      validateEventPayload(saved, { eventId: 'event-1', recipeId: 4 }),
    ).toThrow(/field "recipeId" must be a string/);
  });

  it('accepts nullable shopping fields and reads the idempotency key', () => {
    const payload = validateEventPayload(
      SHOPPING_ITEM_PURCHASED_EVENT,
      purchased(),
    );

    expect(payload.foodId).toBeNull();
    expect(payload.locationId).toBe('location-1');
    expect(payload.restockRequested).toBe(true);
    expect(readIdempotencyKey(SHOPPING_ITEM_PURCHASED_EVENT, payload)).toBe(
      'event-1',
    );
  });

  it('rejects a payload schema the bus cannot compile', () => {
    const contract: EventContract = {
      ...saved,
      payloadSchema: { eventId: 'uuid' },
    };

    expect(() =>
      validateEventPayload(contract, { eventId: 'event-1' }),
    ).toThrow(EventSchemaError);
    expect(() =>
      validateEventPayload(contract, { eventId: 'event-1' }),
    ).toThrow(
      /payloadSchema field "eventId" must be "string", "number", "boolean"/,
    );
  });
});

function purchased(): Record<string, unknown> {
  return {
    eventId: 'event-1',
    householdId: 'household-1',
    actorUserId: 'user-1',
    shoppingItemId: 'item-1',
    foodId: null,
    name: 'Oats',
    quantity: 1.5,
    unit: 'kg',
    locationId: 'location-1',
    sourceModule: 'shopping',
    restockRequested: true,
    expiryDate: null,
  };
}
