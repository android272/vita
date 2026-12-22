import { describe, expect, it } from 'vitest';
import {
  SHOPPING_VISIBILITIES,
  isShoppingVisibility,
  type ShoppingItemResponse,
} from './shopping.js';

describe('shopping visibility', () => {
  it('keeps HOUSEHOLD, PRIVATE, and SELECTED_USERS as the item visibilities', () => {
    expect(SHOPPING_VISIBILITIES).toEqual([
      'HOUSEHOLD',
      'PRIVATE',
      'SELECTED_USERS',
    ]);
    expect(isShoppingVisibility('HOUSEHOLD')).toBe(true);
    expect(isShoppingVisibility('SHARED')).toBe(false);
  });

  it('types an item response without a catalog relation', () => {
    const item: ShoppingItemResponse = {
      id: 'item-1',
      householdId: 'home',
      listId: 'list-1',
      foodId: null,
      name: 'Milk',
      nameKey: 'milk',
      quantity: '1',
      unit: 'gallon',
      checked: false,
      checkedBy: null,
      checkedAt: null,
      source: 'MANUAL',
      sourceModule: 'shopping',
      store: null,
      category: null,
      visibility: 'HOUSEHOLD',
      visibleUserIds: [],
      createdBy: 'member',
      createdAt: '2026-12-22T00:00:00.000Z',
      updatedAt: '2026-12-22T00:00:00.000Z',
    };
    expect(item.foodId).toBeNull();
  });
});
