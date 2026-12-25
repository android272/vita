import { describe, expect, it } from 'vitest';
import { parseModuleManifest } from './parse-manifest.js';
import {
  SHOPPING_ITEM_PURCHASED_EVENT,
  SHOPPING_ITEM_PURCHASED_FIELDS,
  type ShoppingItemPurchasedPayload,
} from './shopping-item-purchased.js';
import {
  SHOPPING_ITEM_UNPURCHASED_EVENT,
  SHOPPING_ITEM_UNPURCHASED_FIELDS,
} from './shopping-item-unpurchased.js';

describe('shopping.item.purchased version 1', () => {
  it('lists the fields from MODULES.md section 9.1', () => {
    expect(Object.keys(SHOPPING_ITEM_PURCHASED_EVENT.payloadSchema)).toEqual([
      ...SHOPPING_ITEM_PURCHASED_FIELDS,
    ]);
    expect(SHOPPING_ITEM_PURCHASED_EVENT).toMatchObject({
      name: 'shopping.item.purchased',
      version: 1,
      moduleId: 'shopping',
      sensitivity: 'identifiers-only',
      idempotency: 'eventId',
    });
    expect(SHOPPING_ITEM_PURCHASED_EVENT.payloadSchema.foodId).toEqual({
      type: 'string',
      nullable: true,
    });
    expect(SHOPPING_ITEM_PURCHASED_EVENT.payloadSchema.locationId).toEqual({
      type: 'string',
      nullable: true,
    });
    expect(SHOPPING_ITEM_PURCHASED_EVENT.payloadSchema.expiryDate).toEqual({
      type: 'string',
      nullable: true,
    });
    expect(SHOPPING_ITEM_PURCHASED_EVENT.payloadSchema.restockRequested).toBe(
      'boolean',
    );
    expect(SHOPPING_ITEM_PURCHASED_EVENT.payloadSchema.quantity).toBe('number');
  });

  it('parses as a shopping publication', () => {
    const parsed = parseModuleManifest(
      {
        id: 'shopping',
        name: 'Shopping lists',
        description: 'Build shopping lists.',
        version: '0.1.0',
        platformVersion: '1',
        defaultEnabled: true,
        permissions: ['shopping:write'],
        events: {
          publishes: [SHOPPING_ITEM_PURCHASED_EVENT],
          subscribes: [],
        },
      },
      'shopping',
    );

    expect(parsed.events.publishes[0]).toEqual(SHOPPING_ITEM_PURCHASED_EVENT);
  });

  it('types a payload that carries ids and the contract fields', () => {
    const payload: ShoppingItemPurchasedPayload = {
      eventId: 'event-1',
      householdId: 'household-1',
      actorUserId: 'user-1',
      shoppingItemId: 'item-1',
      foodId: null,
      name: 'Oats',
      quantity: 1,
      unit: 'kg',
      locationId: 'location-1',
      sourceModule: 'shopping',
      restockRequested: true,
      expiryDate: null,
    };

    expect(payload.restockRequested).toBe(true);
    expect(payload.foodId).toBeNull();
  });
});

describe('shopping.item.unpurchased version 1', () => {
  it('lists identifier fields for a purchase reversal', () => {
    expect(Object.keys(SHOPPING_ITEM_UNPURCHASED_EVENT.payloadSchema)).toEqual([
      ...SHOPPING_ITEM_UNPURCHASED_FIELDS,
    ]);
    expect(SHOPPING_ITEM_UNPURCHASED_EVENT).toMatchObject({
      name: 'shopping.item.unpurchased',
      version: 1,
      moduleId: 'shopping',
      sensitivity: 'identifiers-only',
      idempotency: 'eventId',
    });
  });
});
