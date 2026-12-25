import { describe, expect, it } from 'vitest';
import { SHOPPING_PRIVATE_EVENT_NAME } from '@vita/contracts';
import type { ShoppingItemRecord } from './shopping.js';
import { shoppingItemPurchasedPayload } from './shopping-purchase-event.js';

const householdItem = item({
  visibility: 'HOUSEHOLD',
  name: 'oats',
  foodId: 'food-1',
  quantity: '2',
  unit: 'kg',
});

describe('shopping purchase event privacy', () => {
  it('keeps household-visible restock fields', () => {
    const payload = shoppingItemPurchasedPayload({
      eventId: 'event-1',
      householdId: 'home',
      actorUserId: 'member',
      item: householdItem,
      check: {
        skipPantryRestock: false,
        restockLocationId: 'pantry',
        expiryDate: '2026-12-31',
      },
      restockEnabled: true,
    });
    expect(payload).toMatchObject({
      foodId: 'food-1',
      name: 'oats',
      quantity: 2,
      unit: 'kg',
      locationId: 'pantry',
      restockRequested: true,
      expiryDate: '2026-12-31',
    });
  });

  it('redacts PRIVATE item details and never requests restock', () => {
    const payload = shoppingItemPurchasedPayload({
      eventId: 'event-2',
      householdId: 'home',
      actorUserId: 'member',
      item: item({
        visibility: 'PRIVATE',
        name: 'secret chocolate',
        foodId: 'food-secret',
        quantity: '3',
        unit: 'bar',
      }),
      check: {
        skipPantryRestock: false,
        restockLocationId: 'fridge',
        expiryDate: '2026-12-31',
      },
      restockEnabled: true,
    });
    expect(payload.restockRequested).toBe(false);
    expect(payload.name).toBe(SHOPPING_PRIVATE_EVENT_NAME);
    expect(payload.name).not.toBe('secret chocolate');
    expect(payload.foodId).toBeNull();
    expect(payload.locationId).toBeNull();
    expect(payload.expiryDate).toBeNull();
    expect(JSON.stringify(payload)).not.toContain('secret chocolate');
    expect(JSON.stringify(payload)).not.toContain('food-secret');
  });

  it('redacts SELECTED_USERS item details the same way', () => {
    const payload = shoppingItemPurchasedPayload({
      eventId: 'event-3',
      householdId: 'home',
      actorUserId: 'member',
      item: item({
        visibility: 'SELECTED_USERS',
        name: 'shared only tea',
        foodId: 'food-tea',
        quantity: '1',
        unit: 'box',
        visibleUserIds: ['cook'],
      }),
      check: {
        skipPantryRestock: false,
        restockLocationId: null,
        expiryDate: null,
      },
      restockEnabled: true,
    });
    expect(payload).toMatchObject({
      name: SHOPPING_PRIVATE_EVENT_NAME,
      foodId: null,
      restockRequested: false,
    });
    expect(JSON.stringify(payload)).not.toContain('shared only tea');
  });

  it('redacts Sensitive household item details the same way', () => {
    const payload = shoppingItemPurchasedPayload({
      eventId: 'event-4',
      householdId: 'home',
      actorUserId: 'member',
      item: item({
        visibility: 'HOUSEHOLD',
        sensitivity: 'SENSITIVE',
        name: 'sensitive saffron',
        foodId: 'food-saffron',
        quantity: '1',
        unit: 'g',
      }),
      check: {
        skipPantryRestock: false,
        restockLocationId: 'pantry',
        expiryDate: null,
      },
      restockEnabled: true,
    });
    expect(payload.restockRequested).toBe(false);
    expect(payload.name).toBe(SHOPPING_PRIVATE_EVENT_NAME);
    expect(JSON.stringify(payload)).not.toContain('sensitive saffron');
  });
});

function item(
  overrides: Partial<ShoppingItemRecord> &
    Pick<ShoppingItemRecord, 'visibility' | 'name'>,
): ShoppingItemRecord {
  return {
    id: 'item-1',
    householdId: 'home',
    listId: 'list-1',
    foodId: overrides.foodId ?? null,
    name: overrides.name,
    nameKey: overrides.name,
    quantity: overrides.quantity ?? '1',
    unit: overrides.unit ?? 'each',
    source: 'MANUAL',
    sourceModule: 'shopping',
    store: null,
    category: null,
    visibility: overrides.visibility,
    visibleUserIds: overrides.visibleUserIds ?? [],
    createdBy: 'member',
    ownershipScope: 'HOUSEHOLD',
    privacyControllerUserId: 'member',
    sensitivity: overrides.sensitivity ?? 'STANDARD',
    generationStart: null,
    generationEnd: null,
    checked: false,
    checkedBy: null,
    checkedAt: null,
    createdAt: new Date('2026-12-25T00:00:00.000Z'),
    updatedAt: new Date('2026-12-25T00:00:00.000Z'),
  };
}
