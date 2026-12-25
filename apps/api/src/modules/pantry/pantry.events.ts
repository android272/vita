import {
  SHOPPING_ITEM_PURCHASED_EVENT,
  SHOPPING_ITEM_UNPURCHASED_EVENT,
} from '@vita/contracts';
import type { EventSubscribeRegistration } from '../../events/event-types.js';
import type { PantryService } from './pantry.service.js';
import { canonicalDecimal } from './pantry-quantity.js';

export const PANTRY_PURCHASED_OPERATION = 'pantry.restock';
export const PANTRY_UNPURCHASED_OPERATION = 'pantry.restock.reverse';

let pantryRestock: PantryService | undefined;

/** Bound by PantryModule after Nest creates PantryService. */
export function bindPantryRestock(service: PantryService): void {
  pantryRestock = service;
}

export function resetPantryRestock(): void {
  pantryRestock = undefined;
}

/**
 * Pantry subscribers for shopping purchase and reversal.
 * Handlers call PantryService and do not write shopping tables.
 */
export function pantryEventSubscribers(): readonly EventSubscribeRegistration[] {
  return [
    {
      moduleId: 'pantry',
      contract: SHOPPING_ITEM_PURCHASED_EVENT,
      operation: PANTRY_PURCHASED_OPERATION,
      delivery: 'inline',
      permission: 'pantry:write',
      handle: async (context) => {
        const payload = context.payload;
        await requirePantry().restockFromPurchase({
          eventId: requiredString(payload.eventId, 'eventId'),
          householdId: requiredString(payload.householdId, 'householdId'),
          actorUserId: requiredString(payload.actorUserId, 'actorUserId'),
          shoppingItemId: requiredString(
            payload.shoppingItemId,
            'shoppingItemId',
          ),
          foodId: optionalString(payload.foodId, 'foodId'),
          name: requiredString(payload.name, 'name'),
          quantity: quantityString(payload.quantity),
          unit: requiredString(payload.unit, 'unit'),
          locationId: optionalString(payload.locationId, 'locationId'),
          expiryDate: optionalString(payload.expiryDate, 'expiryDate'),
          restockRequested: requiredBoolean(
            payload.restockRequested,
            'restockRequested',
          ),
        });
      },
    },
    {
      moduleId: 'pantry',
      contract: SHOPPING_ITEM_UNPURCHASED_EVENT,
      operation: PANTRY_UNPURCHASED_OPERATION,
      delivery: 'inline',
      permission: 'pantry:write',
      handle: async (context) => {
        const payload = context.payload;
        await requirePantry().reversePurchaseRestock({
          eventId: requiredString(payload.eventId, 'eventId'),
          householdId: requiredString(payload.householdId, 'householdId'),
          actorUserId: requiredString(payload.actorUserId, 'actorUserId'),
          shoppingItemId: requiredString(
            payload.shoppingItemId,
            'shoppingItemId',
          ),
        });
      },
    },
  ];
}

function requirePantry(): PantryService {
  if (pantryRestock === undefined) {
    throw new Error('Pantry restock is not bound.');
  }
  return pantryRestock;
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Shopping restock event is missing ${field}.`);
  }
  return value;
}

function optionalString(value: unknown, field: string): string | null {
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new Error(`Shopping restock event has an invalid ${field}.`);
  }
  return value;
}

function requiredBoolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') {
    throw new Error(`Shopping restock event is missing ${field}.`);
  }
  return value;
}

function quantityString(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error('Shopping restock event is missing quantity.');
  }
  return canonicalDecimal(value.toString());
}
