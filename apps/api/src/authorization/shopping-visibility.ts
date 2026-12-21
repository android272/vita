import { Injectable } from '@nestjs/common';

/**
 * Resource type for a shopping list item.
 * `ShoppingItemVisibility` applies HOUSEHOLD, PRIVATE, and SELECTED_USERS.
 */
export const SHOPPING_ITEM_RESOURCE = 'shopping-item';

/** Resource type recorded when a file download is authorized. */
export const FILE_ASSET_RESOURCE = 'file-asset';

export interface ShoppingItemVisibilityQuery {
  userId: string;
  householdId: string;
  itemId: string;
}

/**
 * Whether this caller may see one shopping item.
 * The shopping module owns the rule. `false` means invisible or absent.
 * Callers report that as not found. Issue #34 replaces the default binding.
 */
export interface ShoppingItemVisibility {
  canSee(query: ShoppingItemVisibilityQuery): Promise<boolean>;
}

/**
 * Nest token for `ShoppingItemVisibility`.
 * `AuthorizationModule` binds `ClosedShoppingVisibility` until the shopping
 * module provides the real rule.
 */
export const SHOPPING_VISIBILITY = Symbol('SHOPPING_VISIBILITY');

/**
 * Fail-closed stand-in. No shopping item is visible until #34 binds the
 * shopping service to `SHOPPING_VISIBILITY`.
 */
@Injectable()
export class ClosedShoppingVisibility implements ShoppingItemVisibility {
  canSee(): Promise<boolean> {
    return Promise.resolve(false);
  }
}
