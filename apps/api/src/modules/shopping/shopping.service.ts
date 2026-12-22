import { Injectable } from '@nestjs/common';
import { FoodNotFoundError } from '../../catalog/food.repository.js';
import { FoodService } from '../../catalog/food.service.js';
import { HouseholdRepository } from '../../repository/household.repository.js';
import { UserRepository } from '../../repository/user.repository.js';
import {
  preferenceWrites,
  resolveLearnedStore,
} from './shopping-store-preference.js';
import { canSeeShoppingItem } from './shopping-visibility-rule.js';
import {
  SHOPPING_SELECTED_USERS_HOUSEHOLD_MESSAGE,
  ShoppingInputError,
  ShoppingItemNotFoundError,
  ShoppingListNotFoundError,
} from './shopping.error.js';
import type {
  ShoppingItemDraft,
  ShoppingItemQuery,
  ShoppingItemRecord,
  ShoppingItemUpdate,
  ShoppingListDraft,
  ShoppingListRecord,
  ShoppingListUpdate,
} from './shopping.js';
import { ShoppingRepository } from './shopping.repository.js';

export interface ShoppingItemList {
  items: ShoppingItemRecord[];
  groups?: ShoppingItemGroupResponseRecords[];
}

interface ShoppingItemGroupResponseRecords {
  key: string | null;
  items: ShoppingItemRecord[];
}

/**
 * Platform shopping list.
 * Other modules add items through this service. They do not write shopping tables.
 * Visibility is HOUSEHOLD, PRIVATE, or SELECTED_USERS on every read and write.
 */
@Injectable()
export class ShoppingService {
  constructor(
    private readonly shopping: ShoppingRepository,
    private readonly foods: FoodService,
    private readonly households: HouseholdRepository,
    private readonly users: UserRepository,
  ) {}

  listLists(householdId: string): Promise<ShoppingListRecord[]> {
    return this.shopping.listLists(householdId);
  }

  async getList(householdId: string, id: string): Promise<ShoppingListRecord> {
    const list = await this.shopping.findList(householdId, id);
    if (list === null) {
      throw new ShoppingListNotFoundError();
    }
    return list;
  }

  createList(
    householdId: string,
    draft: ShoppingListDraft,
    createdById: string,
  ): Promise<ShoppingListRecord> {
    return this.shopping.createList(householdId, draft, createdById);
  }

  async updateList(
    householdId: string,
    id: string,
    update: ShoppingListUpdate,
  ): Promise<ShoppingListRecord> {
    const list = await this.shopping.updateList(householdId, id, update);
    if (list === null) {
      throw new ShoppingListNotFoundError();
    }
    return list;
  }

  /**
   * Soft-deletes items the caller can see. Hidden items stay.
   * The list is removed only when no active items remain.
   */
  async deleteList(
    householdId: string,
    id: string,
    userId: string,
  ): Promise<void> {
    await this.getList(householdId, id);
    const items = await this.shopping.listItems(householdId, id);
    const visibleIds = items
      .filter((item) => canSeeShoppingItem(item, userId))
      .map((item) => item.id);
    await this.shopping.deleteItems(visibleIds);
    const remaining = await this.shopping.listItems(householdId, id);
    if (remaining.length === 0) {
      await this.shopping.deleteList(householdId, id);
    }
  }

  async listItems(
    householdId: string,
    listId: string,
    userId: string,
    query: ShoppingItemQuery,
  ): Promise<ShoppingItemList> {
    await this.getList(householdId, listId);
    const visible = (await this.shopping.listItems(householdId, listId)).filter(
      (item) => canSeeShoppingItem(item, userId),
    );
    const filtered =
      query.store === null
        ? visible
        : visible.filter((item) => item.store === query.store);
    if (query.groupBy === null) {
      return { items: filtered };
    }
    return {
      items: filtered,
      groups: groupItems(filtered, query.groupBy),
    };
  }

  async getItem(
    householdId: string,
    id: string,
    userId: string,
  ): Promise<ShoppingItemRecord> {
    const item = await this.shopping.findItem(householdId, id);
    if (item === null || !canSeeShoppingItem(item, userId)) {
      throw new ShoppingItemNotFoundError();
    }
    return item;
  }

  /**
   * Adds an item for any module. Store and category are optional.
   * When store is omitted, a learned item store wins over a category store.
   */
  async addItem(
    householdId: string,
    userId: string,
    draft: ShoppingItemDraft,
  ): Promise<ShoppingItemRecord> {
    await this.getList(householdId, draft.listId);
    await this.assertFood(householdId, draft.foodId);
    await this.assertVisibleUsers(
      householdId,
      draft.visibility,
      draft.visibleUserIds,
    );
    const store =
      draft.store ??
      resolveLearnedStore(
        {
          foodId: draft.foodId,
          nameKey: draft.nameKey,
          category: draft.category,
        },
        await this.shopping.listPreferences(householdId),
      );
    const created = await this.shopping.createItem(
      householdId,
      { ...draft, store },
      userId,
    );
    if (draft.store !== null) {
      await this.rememberStore(householdId, created, draft.store);
    }
    return created;
  }

  async updateItem(
    householdId: string,
    id: string,
    userId: string,
    update: ShoppingItemUpdate,
  ): Promise<ShoppingItemRecord> {
    const current = await this.getItem(householdId, id, userId);
    const nextVisibility = update.visibility ?? current.visibility;
    const nextVisible =
      update.visibleUserIds ??
      (nextVisibility === 'SELECTED_USERS' ? current.visibleUserIds : []);
    if (
      update.visibility !== undefined ||
      update.visibleUserIds !== undefined
    ) {
      await this.assertVisibleUsers(householdId, nextVisibility, nextVisible);
    }
    if (update.foodId !== undefined) {
      await this.assertFood(householdId, update.foodId);
    }
    const patched: ShoppingItemUpdate = { ...update };
    if (
      update.visibility !== undefined &&
      update.visibility !== 'SELECTED_USERS'
    ) {
      patched.visibleUserIds = [];
    } else if (
      update.visibility === 'SELECTED_USERS' &&
      update.visibleUserIds === undefined
    ) {
      patched.visibleUserIds = current.visibleUserIds;
    }
    const saved = await this.shopping.updateItem(householdId, id, patched);
    if (saved === null) {
      throw new ShoppingItemNotFoundError();
    }
    if (update.store !== undefined && update.store !== null) {
      await this.rememberStore(householdId, saved, update.store);
    } else if (
      update.category !== undefined &&
      update.category !== null &&
      saved.store !== null
    ) {
      await this.rememberStore(householdId, saved, saved.store);
    }
    return saved;
  }

  async checkItem(
    householdId: string,
    id: string,
    userId: string,
  ): Promise<ShoppingItemRecord> {
    await this.getItem(householdId, id, userId);
    const item = await this.shopping.setChecked(householdId, id, true, userId);
    if (item === null) {
      throw new ShoppingItemNotFoundError();
    }
    return item;
  }

  async uncheckItem(
    householdId: string,
    id: string,
    userId: string,
  ): Promise<ShoppingItemRecord> {
    await this.getItem(householdId, id, userId);
    const item = await this.shopping.setChecked(householdId, id, false, userId);
    if (item === null) {
      throw new ShoppingItemNotFoundError();
    }
    return item;
  }

  async clearChecked(
    householdId: string,
    listId: string,
    userId: string,
  ): Promise<string[]> {
    await this.getList(householdId, listId);
    const visibleChecked = (
      await this.shopping.listItems(householdId, listId)
    ).filter((item) => item.checked && canSeeShoppingItem(item, userId));
    const ids = visibleChecked.map((item) => item.id);
    await this.shopping.deleteItems(ids);
    return ids;
  }

  async deleteItem(
    householdId: string,
    id: string,
    userId: string,
  ): Promise<void> {
    await this.getItem(householdId, id, userId);
    const removed = await this.shopping.deleteItem(householdId, id);
    if (!removed) {
      throw new ShoppingItemNotFoundError();
    }
  }

  private async rememberStore(
    householdId: string,
    item: ShoppingItemRecord,
    store: string,
  ): Promise<void> {
    await this.shopping.upsertPreferences(
      householdId,
      preferenceWrites({
        foodId: item.foodId,
        nameKey: item.nameKey,
        category: item.category,
        store,
      }),
    );
  }

  private async assertFood(
    householdId: string,
    foodId: string | null,
  ): Promise<void> {
    if (foodId === null) {
      return;
    }
    try {
      await this.foods.get(householdId, foodId);
    } catch (error: unknown) {
      if (error instanceof FoodNotFoundError) {
        throw new ShoppingInputError('Food was not found.');
      }
      throw error;
    }
  }

  private async assertVisibleUsers(
    householdId: string,
    visibility: ShoppingItemDraft['visibility'],
    visibleUserIds: readonly string[],
  ): Promise<void> {
    if (visibility !== 'SELECTED_USERS') {
      return;
    }
    for (const memberId of visibleUserIds) {
      const user = await this.users.findById(memberId);
      const membership = await this.households.findMembership(
        memberId,
        householdId,
      );
      if (user === null || !user.active || membership === null) {
        throw new ShoppingInputError(SHOPPING_SELECTED_USERS_HOUSEHOLD_MESSAGE);
      }
    }
  }
}

function groupItems(
  items: readonly ShoppingItemRecord[],
  groupBy: 'store' | 'category',
): ShoppingItemGroupResponseRecords[] {
  const groups = new Map<string | null, ShoppingItemRecord[]>();
  for (const item of items) {
    const key = groupBy === 'store' ? item.store : item.category;
    const bucket = groups.get(key);
    if (bucket === undefined) {
      groups.set(key, [item]);
    } else {
      bucket.push(item);
    }
  }
  return [...groups.entries()]
    .sort(([left], [right]) => compareGroupKey(left, right))
    .map(([key, grouped]) => ({ key, items: grouped }));
}

function compareGroupKey(left: string | null, right: string | null): number {
  if (left === null && right === null) {
    return 0;
  }
  if (left === null) {
    return 1;
  }
  if (right === null) {
    return -1;
  }
  return left.localeCompare(right);
}
