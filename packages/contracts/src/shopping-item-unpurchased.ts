import type { EventContract } from './event.js';

/**
 * `shopping.item.unpurchased` version 1.
 * Shopping publishes this when a bought item is unchecked so pantry can
 * reverse the matching restock. Identifiers only.
 */
export const SHOPPING_ITEM_UNPURCHASED_FIELDS = [
  'eventId',
  'householdId',
  'actorUserId',
  'shoppingItemId',
] as const;

export type ShoppingItemUnpurchasedField =
  (typeof SHOPPING_ITEM_UNPURCHASED_FIELDS)[number];

export interface ShoppingItemUnpurchasedPayload {
  eventId: string;
  householdId: string;
  actorUserId: string;
  shoppingItemId: string;
}

export const SHOPPING_ITEM_UNPURCHASED_EVENT: EventContract = {
  name: 'shopping.item.unpurchased',
  version: 1,
  moduleId: 'shopping',
  payloadSchema: {
    eventId: 'string',
    householdId: 'string',
    actorUserId: 'string',
    shoppingItemId: 'string',
  },
  sensitivity: 'identifiers-only',
  idempotency: 'eventId',
};
