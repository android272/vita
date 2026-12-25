import { Injectable, Optional } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service.js';
import { auditRecorder, recordChange } from '../../audit/record-change.js';
import { userActor } from '../../audit/audit-types.js';
import { FoodNotFoundError } from '../../catalog/food.repository.js';
import { FoodService } from '../../catalog/food.service.js';
import { EventBus } from '../../events/event-bus.service.js';
import { HouseholdRepository } from '../../repository/household.repository.js';
import { UserRepository } from '../../repository/user.repository.js';
import { SettingsService } from '../../settings/settings.service.js';
import {
  preferenceWrites,
  resolveLearnedStore,
} from './shopping-store-preference.js';
import { AuthorizationChangeError } from '../../authorization/authorization-errors.js';
import { PrivacyControllerService } from '../../authorization/privacy-controller.service.js';
import { SHOPPING_ITEM_RESOURCE } from '../../authorization/shopping-visibility.js';
import {
  canSeeShoppingItem,
  shoppingPrivacyController,
} from './shopping-visibility-rule.js';
import {
  SHOPPING_SELECTED_USERS_HOUSEHOLD_MESSAGE,
  ShoppingInputError,
  ShoppingItemNotFoundError,
  ShoppingListNotFoundError,
} from './shopping.error.js';
import type {
  ShoppingCheckOff,
  ShoppingItemDraft,
  ShoppingItemQuery,
  ShoppingItemRecord,
  ShoppingItemUpdate,
  ShoppingListDraft,
  ShoppingListRecord,
  ShoppingListUpdate,
} from './shopping.js';
import { SHOPPING_MODULE_ID, SHOPPING_RESTOCK_PANTRY_KEY } from './shopping.js';
import { shoppingItemPurchasedPayload } from './shopping-purchase-event.js';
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
    private readonly events: EventBus,
    private readonly settings: SettingsService,
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly privacy?: PrivacyControllerService,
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

  async createList(
    householdId: string,
    draft: ShoppingListDraft,
    createdById: string,
  ): Promise<ShoppingListRecord> {
    const created = await this.shopping.createList(
      householdId,
      draft,
      createdById,
    );
    await recordChange(this.audit, {
      actorUserId: createdById,
      action: 'CREATED',
      resourceType: 'shopping-list',
      resourceId: created.id,
      moduleId: SHOPPING_MODULE_ID,
      householdId,
    });
    return created;
  }

  async updateList(
    householdId: string,
    id: string,
    update: ShoppingListUpdate,
    updatedById: string,
  ): Promise<ShoppingListRecord> {
    const list = await this.shopping.updateList(
      householdId,
      id,
      update,
      updatedById,
    );
    if (list === null) {
      throw new ShoppingListNotFoundError();
    }
    await recordChange(this.audit, {
      actorUserId: updatedById,
      action: 'UPDATED',
      resourceType: 'shopping-list',
      resourceId: list.id,
      moduleId: SHOPPING_MODULE_ID,
      householdId,
    });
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
    await this.shopping.deleteItems(visibleIds, userId);
    const remaining = await this.shopping.listItems(householdId, id);
    if (remaining.length === 0) {
      await this.shopping.deleteList(householdId, id, userId);
    }
    await recordChange(this.audit, {
      actorUserId: userId,
      action: 'DELETED',
      resourceType: 'shopping-list',
      resourceId: id,
      moduleId: SHOPPING_MODULE_ID,
      householdId,
    });
  }

  async listVisibleHouseholdItems(
    householdId: string,
    userId: string,
  ): Promise<ShoppingItemRecord[]> {
    const lists = await this.shopping.listLists(householdId);
    const items: ShoppingItemRecord[] = [];
    for (const list of lists) {
      const rows = await this.shopping.listItems(householdId, list.id);
      for (const item of rows) {
        if (canSeeShoppingItem(item, userId)) {
          items.push(item);
        }
      }
    }
    return items;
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
    await auditRecorder(this.audit).recordRead({
      actor: userActor(userId),
      resourceType: 'shopping-item',
      resourceId: item.id,
      moduleId: SHOPPING_MODULE_ID,
      householdId,
      ownerUserId: item.createdBy,
      readKind:
        item.sensitivity === 'SENSITIVE'
          ? 'sensitive'
          : item.visibility === 'HOUSEHOLD'
            ? 'standard-household'
            : 'private',
      privateRecord: item.visibility !== 'HOUSEHOLD',
      sensitivity: item.sensitivity,
    });
    return item;
  }

  /**
   * Adds an item for any module. Store and category are optional.
   * When store is omitted, a learned item store wins over a category store.
   */
  /**
   * Visible generated lines for one list and inclusive meal-plan range.
   * Hidden PRIVATE and SELECTED_USERS items are omitted and are not counted.
   */
  async listVisibleGeneratedForRange(
    householdId: string,
    listId: string,
    userId: string,
    start: string,
    end: string,
  ): Promise<ShoppingItemRecord[]> {
    await this.getList(householdId, listId);
    return (await this.shopping.listItems(householdId, listId)).filter(
      (item) =>
        canSeeShoppingItem(item, userId) &&
        item.generationStart === start &&
        item.generationEnd === end,
    );
  }

  /**
   * Adds generated meal-plan lines onto a list.
   * When the caller can already see generated items for this range, those
   * items are returned and no new rows are written.
   */
  async addGeneratedMealPlanItems(
    householdId: string,
    userId: string,
    listId: string,
    start: string,
    end: string,
    drafts: readonly Omit<
      ShoppingItemDraft,
      | 'listId'
      | 'source'
      | 'sourceModule'
      | 'visibility'
      | 'visibleUserIds'
      | 'store'
      | 'generationStart'
      | 'generationEnd'
    >[],
  ): Promise<{ created: boolean; items: ShoppingItemRecord[] }> {
    const existing = await this.listVisibleGeneratedForRange(
      householdId,
      listId,
      userId,
      start,
      end,
    );
    if (existing.length > 0) {
      return { created: false, items: existing };
    }
    const items: ShoppingItemRecord[] = [];
    for (const draft of drafts) {
      items.push(
        await this.addItem(householdId, userId, {
          ...draft,
          listId,
          source: 'MEAL_PLAN',
          sourceModule: 'meal-planning',
          store: null,
          visibility: 'HOUSEHOLD',
          visibleUserIds: [],
          generationStart: start,
          generationEnd: end,
        }),
      );
    }
    return { created: true, items };
  }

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
    await this.privacy?.ensureController({
      householdId,
      moduleId: SHOPPING_MODULE_ID,
      resourceType: SHOPPING_ITEM_RESOURCE,
      resourceId: created.id,
      createdById: userId,
    });
    if (created.visibility !== 'HOUSEHOLD') {
      await this.privacy?.changeVisibility({
        actorUserId: userId,
        householdId,
        householdRole: 'MEMBER',
        moduleId: SHOPPING_MODULE_ID,
        resourceType: SHOPPING_ITEM_RESOURCE,
        resourceId: created.id,
        createdById: userId,
        visibility: created.visibility,
        selectedUserIds: created.visibleUserIds,
      });
    }
    if (draft.store !== null) {
      await this.rememberStore(householdId, created, draft.store);
    }
    await recordChange(this.audit, {
      actorUserId: userId,
      action: 'CREATED',
      resourceType: 'shopping-item',
      resourceId: created.id,
      moduleId: SHOPPING_MODULE_ID,
      householdId,
      ownerUserId: created.createdBy,
    });
    if (created.visibility !== 'HOUSEHOLD') {
      await recordChange(this.audit, {
        actorUserId: userId,
        action: 'PERMISSION_CHANGED',
        resourceType: 'shopping-item',
        resourceId: created.id,
        moduleId: SHOPPING_MODULE_ID,
        householdId,
        ownerUserId: created.createdBy,
        metadata: { visibility: created.visibility },
      });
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
      await this.assertCanChangeVisibility(householdId, userId, current);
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
    const saved = await this.shopping.updateItem(
      householdId,
      id,
      patched,
      userId,
    );
    if (saved === null) {
      throw new ShoppingItemNotFoundError();
    }
    if (
      this.privacy !== undefined &&
      (update.visibility !== undefined || update.visibleUserIds !== undefined)
    ) {
      await this.privacy.changeVisibility({
        actorUserId: userId,
        householdId,
        householdRole: 'MEMBER',
        moduleId: SHOPPING_MODULE_ID,
        resourceType: SHOPPING_ITEM_RESOURCE,
        resourceId: saved.id,
        createdById: shoppingPrivacyController(saved),
        visibility: saved.visibility,
        selectedUserIds: saved.visibleUserIds,
      });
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
    await recordChange(this.audit, {
      actorUserId: userId,
      action: 'UPDATED',
      resourceType: 'shopping-item',
      resourceId: saved.id,
      moduleId: SHOPPING_MODULE_ID,
      householdId,
      ownerUserId: saved.createdBy,
    });
    if (
      update.visibility !== undefined &&
      update.visibility !== current.visibility
    ) {
      await recordChange(this.audit, {
        actorUserId: userId,
        action: 'PERMISSION_CHANGED',
        resourceType: 'shopping-item',
        resourceId: saved.id,
        moduleId: SHOPPING_MODULE_ID,
        householdId,
        ownerUserId: saved.createdBy,
        metadata: {
          visibility: saved.visibility,
          previousVisibility: current.visibility,
        },
      });
    }
    return saved;
  }

  async checkItem(
    householdId: string,
    id: string,
    userId: string,
    check: ShoppingCheckOff = {
      skipPantryRestock: false,
      restockLocationId: null,
      expiryDate: null,
    },
  ): Promise<ShoppingItemRecord> {
    const current = await this.getItem(householdId, id, userId);
    if (current.checked) {
      return current;
    }
    const item = await this.shopping.setChecked(householdId, id, true, userId);
    if (item === null) {
      throw new ShoppingItemNotFoundError();
    }
    try {
      await this.publishPurchased(householdId, userId, item, check);
    } catch (error: unknown) {
      await this.shopping.setChecked(householdId, id, false, userId);
      throw error;
    }
    await recordChange(this.audit, {
      actorUserId: userId,
      action: 'UPDATED',
      resourceType: 'shopping-item',
      resourceId: item.id,
      moduleId: SHOPPING_MODULE_ID,
      householdId,
      ownerUserId: item.createdBy,
    });
    return item;
  }

  async uncheckItem(
    householdId: string,
    id: string,
    userId: string,
  ): Promise<ShoppingItemRecord> {
    const current = await this.getItem(householdId, id, userId);
    if (!current.checked) {
      return current;
    }
    const item = await this.shopping.setChecked(householdId, id, false, userId);
    if (item === null) {
      throw new ShoppingItemNotFoundError();
    }
    try {
      await this.events.publish({
        moduleId: SHOPPING_MODULE_ID,
        name: 'shopping.item.unpurchased',
        version: 1,
        payload: {
          eventId: crypto.randomUUID(),
          householdId,
          actorUserId: userId,
          shoppingItemId: item.id,
        },
        principal: { kind: 'user', userId, householdId },
      });
    } catch (error: unknown) {
      await this.shopping.setChecked(householdId, id, true, userId);
      throw error;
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
    await this.shopping.deleteItems(ids, userId);
    return ids;
  }

  async deleteItem(
    householdId: string,
    id: string,
    userId: string,
  ): Promise<void> {
    await this.getItem(householdId, id, userId);
    const removed = await this.shopping.deleteItem(householdId, id, userId);
    if (!removed) {
      throw new ShoppingItemNotFoundError();
    }
    await recordChange(this.audit, {
      actorUserId: userId,
      action: 'DELETED',
      resourceType: 'shopping-item',
      resourceId: id,
      moduleId: SHOPPING_MODULE_ID,
      householdId,
    });
  }

  private async publishPurchased(
    householdId: string,
    userId: string,
    item: ShoppingItemRecord,
    check: ShoppingCheckOff,
  ): Promise<void> {
    const restockEnabled = await this.restockPantryEnabled(householdId, userId);
    await this.events.publish({
      moduleId: SHOPPING_MODULE_ID,
      name: 'shopping.item.purchased',
      version: 1,
      payload: shoppingItemPurchasedPayload({
        eventId: crypto.randomUUID(),
        householdId,
        actorUserId: userId,
        item,
        check,
        restockEnabled,
      }),
      principal: { kind: 'user', userId, householdId },
    });
  }

  private async restockPantryEnabled(
    householdId: string,
    userId: string,
  ): Promise<boolean> {
    const user = await this.users.findById(userId);
    if (user === null) {
      throw new Error('Shopping check requires a signed-in user.');
    }
    const resolved = await this.settings.resolve(SHOPPING_RESTOCK_PANTRY_KEY, {
      userId,
      instanceRole: user.role,
      activeHouseholdId: householdId,
    });
    if (typeof resolved.value !== 'boolean') {
      throw new Error('shopping.restockPantry must resolve to a boolean.');
    }
    return resolved.value;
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

  private async assertCanChangeVisibility(
    householdId: string,
    userId: string,
    item: ShoppingItemRecord,
  ): Promise<void> {
    if (this.privacy === undefined) {
      if (shoppingPrivacyController(item) !== userId) {
        throw new ShoppingItemNotFoundError();
      }
      return;
    }
    const membership = await this.households.findMembership(
      userId,
      householdId,
    );
    try {
      await this.privacy.assertCanChangeVisibility({
        actorUserId: userId,
        householdRole: membership?.role === 'ADMIN' ? 'ADMIN' : 'MEMBER',
        controllerUserId: shoppingPrivacyController(item),
        moduleId: SHOPPING_MODULE_ID,
      });
    } catch (error: unknown) {
      if (error instanceof AuthorizationChangeError) {
        throw error;
      }
      throw error;
    }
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
