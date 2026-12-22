import { Injectable } from '@nestjs/common';
import type {
  ShoppingItemVisibility,
  ShoppingItemVisibilityQuery,
} from '../../authorization/shopping-visibility.js';
import { canSeeShoppingItem } from './shopping-visibility-rule.js';
import { ShoppingRepository } from './shopping.repository.js';

/**
 * Shopping visibility hook for AuthorizationService.
 * false means the item is missing, deleted, in another household, or hidden.
 */
@Injectable()
export class ShoppingItemVisibilityService implements ShoppingItemVisibility {
  constructor(private readonly shopping: ShoppingRepository) {}

  async canSee(query: ShoppingItemVisibilityQuery): Promise<boolean> {
    const item = await this.shopping.findItem(query.householdId, query.itemId);
    if (item === null) {
      return false;
    }
    return canSeeShoppingItem(item, query.userId);
  }
}
