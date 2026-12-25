import type { EventContract } from './event.js';

/**
 * `shopping.item.purchased` version 1 (docs/MODULES.md section 9.1).
 * `foodId`, `locationId`, and `expiryDate` are nullable. Every other field is
 * required. `expiryDate` is an optional `YYYY-MM-DD` restock hint from check-off.
 *
 * PRIVATE and SELECTED_USERS purchases keep this schema. Shopping writes
 * `name` as `SHOPPING_PRIVATE_EVENT_NAME`, clears item details, and sets
 * `restockRequested` to false so pantry never stores the hidden name.
 */
export const SHOPPING_PRIVATE_EVENT_NAME = 'private-item';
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
  'expiryDate',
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
  expiryDate: string | null;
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
    expiryDate: NULLABLE_STRING,
  },
  sensitivity: 'identifiers-only',
  idempotency: 'eventId',
};
