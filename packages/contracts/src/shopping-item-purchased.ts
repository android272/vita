import type { EventContract } from './event.js';

/**
 * `shopping.item.purchased` version 1 (docs/MODULES.md section 9.1).
 * `foodId` and `locationId` are nullable. Every other field is required.
 * Pantry's subscriber is issue #36 and is not part of this contract.
 */
export const SHOPPING_ITEM_PURCHASED_FIELDS = [
  'eventId',
  'householdId',
  'actorUserId',
  'shoppingItemId',
  'foodId',
  'name',
  'quantity',
  'unit',
  'locationId',
  'sourceModule',
  'restockRequested',
] as const;

export type ShoppingItemPurchasedField =
  (typeof SHOPPING_ITEM_PURCHASED_FIELDS)[number];

export interface ShoppingItemPurchasedPayload {
  eventId: string;
  householdId: string;
  actorUserId: string;
  shoppingItemId: string;
  foodId: string | null;
  name: string;
  quantity: number;
  unit: string;
  locationId: string | null;
  sourceModule: string;
  restockRequested: boolean;
}

const NULLABLE_STRING = { type: 'string', nullable: true } as const;

export const SHOPPING_ITEM_PURCHASED_EVENT: EventContract = {
  name: 'shopping.item.purchased',
  version: 1,
  moduleId: 'shopping',
  payloadSchema: {
    eventId: 'string',
    householdId: 'string',
    actorUserId: 'string',
    shoppingItemId: 'string',
    foodId: NULLABLE_STRING,
    name: 'string',
    quantity: 'number',
    unit: 'string',
    locationId: NULLABLE_STRING,
    sourceModule: 'string',
    restockRequested: 'boolean',
  },
  sensitivity: 'identifiers-only',
  idempotency: 'eventId',
};
