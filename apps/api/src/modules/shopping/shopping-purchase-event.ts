import {
  SHOPPING_PRIVATE_EVENT_NAME,
  type ShoppingItemPurchasedPayload,
} from '@vita/contracts';
import type { ShoppingItemRecord } from './shopping.js';
import {
  SHOPPING_DEFAULT_RESTOCK_QUANTITY,
  SHOPPING_DEFAULT_RESTOCK_UNIT,
} from './shopping.js';
import type { ShoppingCheckOff } from './shopping.js';

export { SHOPPING_PRIVATE_EVENT_NAME };

export function shoppingItemIsHouseholdVisible(
  visibility: ShoppingItemRecord['visibility'],
): boolean {
  return visibility === 'HOUSEHOLD';
}

/**
 * Builds the version 1 purchase payload.
 * HOUSEHOLD items keep the restock fields pantry needs.
 * PRIVATE and SELECTED_USERS items omit the name and other item details and
 * never request a household pantry restock.
 */
export function shoppingItemPurchasedPayload(input: {
  eventId: string;
  householdId: string;
  actorUserId: string;
  item: ShoppingItemRecord;
  check: ShoppingCheckOff;
  restockEnabled: boolean;
}): ShoppingItemPurchasedPayload {
  const householdVisible =
    shoppingItemIsHouseholdVisible(input.item.visibility) &&
    input.item.sensitivity !== 'SENSITIVE';
  if (!householdVisible) {
    return {
      eventId: input.eventId,
      householdId: input.householdId,
      actorUserId: input.actorUserId,
      shoppingItemId: input.item.id,
      foodId: null,
      name: SHOPPING_PRIVATE_EVENT_NAME,
      quantity: Number(SHOPPING_DEFAULT_RESTOCK_QUANTITY),
      unit: SHOPPING_DEFAULT_RESTOCK_UNIT,
      locationId: null,
      sourceModule: input.item.sourceModule,
      restockRequested: false,
      expiryDate: null,
    };
  }
  return {
    eventId: input.eventId,
    householdId: input.householdId,
    actorUserId: input.actorUserId,
    shoppingItemId: input.item.id,
    foodId: input.item.foodId,
    name: input.item.name,
    quantity: restockQuantity(input.item.quantity),
    unit: input.item.unit ?? SHOPPING_DEFAULT_RESTOCK_UNIT,
    locationId: input.check.restockLocationId,
    sourceModule: input.item.sourceModule,
    restockRequested: input.restockEnabled && !input.check.skipPantryRestock,
    expiryDate: input.check.expiryDate,
  };
}

function restockQuantity(quantity: string | null): number {
  const raw = quantity ?? SHOPPING_DEFAULT_RESTOCK_QUANTITY;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error('Shopping restock quantity must be a positive number.');
  }
  return value;
}
