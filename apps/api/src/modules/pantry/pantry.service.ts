import { Injectable, Optional } from '@nestjs/common';
import type { HouseholdRecordVisibility } from '@vita/contracts';
import { AuditService } from '../../audit/audit.service.js';
import { recordChange } from '../../audit/record-change.js';
import { AuthorizationService } from '../../authorization/authorization.service.js';
import {
  PANTRY_ITEM_RESOURCE,
  RecordHiddenError,
  assertCanAccessRecord,
  filterHouseholdRecords,
  householdRecordOwnership,
} from '../../authorization/kitchen-record-access.js';
import { PrivacyControllerService } from '../../authorization/privacy-controller.service.js';
import type { PantryDrawResponse, PantryRollupResponse } from '@vita/types';
import { FoodNotFoundError } from '../../catalog/food.repository.js';
import { FoodService } from '../../catalog/food.service.js';
import { itemMatchesCategory } from './pantry-categories.js';
import { planConsumption } from './pantry-consumption.js';
import {
  planRecipeDeduction,
  type RecipeDeductionPlan,
  type RecipeDeductionRequest,
} from './pantry-recipe-deduction.js';
import {
  buildLocationTree,
  flattenLocationTree,
} from './pantry-location-tree.js';
import { PantryUnitError } from './pantry.error.js';
import {
  PantryInputError,
  PantryLocationNotFoundError,
  PantryNotFoundError,
} from './pantry.error.js';
import { canonicalDecimal, convertQuantity } from './pantry-quantity.js';
import {
  compatibleStockInLocation,
  matchingStock,
  resolveRestockLocationId,
  type PantryRestockPurchase,
  type PantryRestockReversal,
} from './pantry-restock.js';
import {
  addUtcDays,
  isExpiringOnOrBefore,
  lowStockItemIds,
  rollUp,
  utcDay,
} from './pantry-rollup.js';
import {
  pantryNameKey,
  stockLine,
  type PantryConsumeRequest,
  type PantryItemDraft,
  type PantryItemQuery,
  type PantryItemRecord,
  type PantryItemUpdate,
  type PantryLocationDraft,
  type PantryLocationNode,
  type PantryLocationRecord,
  type PantryLocationUpdate,
} from './pantry.js';
import { PantryRepository } from './pantry.repository.js';

export interface PantryLocationList {
  locations: PantryLocationRecord[];
  tree: PantryLocationNode[];
}

export interface PantryItemList {
  items: PantryItemRecord[];
  rollups: PantryRollupResponse[];
}

export interface PantryConsumeResult {
  groupKey: string;
  foodId: string | null;
  name: string;
  requestedQuantity: string;
  requestedUnit: string;
  drawn: PantryDrawResponse[];
  items: PantryItemRecord[];
}

/**
 * Household inventory.
 * Foods are read through FoodService. The household id comes from the session.
 * Recipe cooking deduction calls `previewRecipeDeduction` and
 * `applyRecipeDeduction` with the recipe book's `moduleId`.
 */
@Injectable()
export class PantryService {
  constructor(
    private readonly pantry: PantryRepository,
    private readonly foods: FoodService,
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly authorization?: AuthorizationService,
    @Optional() private readonly privacy?: PrivacyControllerService,
  ) {}

  async listLocations(householdId: string): Promise<PantryLocationList> {
    await this.pantry.ensureDefaultLocations(householdId);
    const records = await this.pantry.listLocations(householdId);
    const tree = buildLocationTree(records);
    return { locations: flattenLocationTree(tree), tree };
  }

  async getLocation(
    householdId: string,
    id: string,
  ): Promise<PantryLocationRecord> {
    await this.pantry.ensureDefaultLocations(householdId);
    const location = await this.pantry.findLocation(householdId, id);
    if (location === null) {
      throw new PantryLocationNotFoundError();
    }
    return location;
  }

  async createLocation(
    householdId: string,
    draft: PantryLocationDraft,
    createdById: string,
  ): Promise<PantryLocationRecord> {
    await this.pantry.ensureDefaultLocations(householdId);
    const created = await this.pantry.createLocation(
      householdId,
      draft,
      createdById,
    );
    await recordChange(this.audit, {
      actorUserId: createdById,
      action: 'CREATED',
      resourceType: 'pantry-location',
      resourceId: created.id,
      moduleId: 'pantry',
      householdId,
    });
    return created;
  }

  async updateLocation(
    householdId: string,
    id: string,
    update: PantryLocationUpdate,
    updatedById: string,
  ): Promise<PantryLocationRecord> {
    await this.pantry.ensureDefaultLocations(householdId);
    const location = await this.pantry.updateLocation(
      householdId,
      id,
      update,
      updatedById,
    );
    if (location === null) {
      throw new PantryLocationNotFoundError();
    }
    await recordChange(this.audit, {
      actorUserId: updatedById,
      action: 'UPDATED',
      resourceType: 'pantry-location',
      resourceId: location.id,
      moduleId: 'pantry',
      householdId,
    });
    return location;
  }

  async deleteLocation(
    householdId: string,
    id: string,
    moveToLocationId: string | null,
    updatedById: string,
  ): Promise<void> {
    await this.pantry.ensureDefaultLocations(householdId);
    const removed = await this.pantry.deleteLocation(
      householdId,
      id,
      moveToLocationId,
      updatedById,
    );
    if (!removed) {
      throw new PantryLocationNotFoundError();
    }
    await recordChange(this.audit, {
      actorUserId: updatedById,
      action: 'DELETED',
      resourceType: 'pantry-location',
      resourceId: id,
      moduleId: 'pantry',
      householdId,
    });
  }

  async listItems(
    householdId: string,
    filter: PantryItemQuery,
    now: Date = new Date(),
    actorUserId?: string,
  ): Promise<PantryItemList> {
    await this.pantry.ensureDefaultLocations(householdId);
    const stored = await this.pantry.listItems(householdId);
    const all = await this.visibleItems(householdId, stored, actorUserId);
    const inCategory = all.filter((item) =>
      itemMatchesCategory(item.categories, filter.category),
    );
    const lines = inCategory.map(stockLine);
    const rollups = rollUp(lines);
    let items = inCategory;
    if (filter.locationId !== null) {
      items = items.filter((item) => item.locationId === filter.locationId);
    }
    if (filter.expiringWithinDays !== null) {
      const cutoff = addUtcDays(utcDay(now), filter.expiringWithinDays);
      items = items.filter((item) =>
        isExpiringOnOrBefore(item.expiresAt, cutoff),
      );
    }
    if (filter.lowStock) {
      const ids = lowStockItemIds(lines, rollups);
      items = items.filter((item) => ids.has(item.id));
    }
    items.sort(compareItems);
    return { items, rollups };
  }

  async getItem(
    householdId: string,
    id: string,
    actorUserId?: string,
  ): Promise<PantryItemRecord> {
    const item = await this.pantry.findItem(householdId, id);
    if (item === null) {
      throw new PantryNotFoundError();
    }
    await this.assertItemVisible(householdId, item, actorUserId, 'pantry:read');
    return item;
  }

  async createItem(
    householdId: string,
    draft: PantryItemDraft,
    createdById: string,
  ): Promise<PantryItemRecord> {
    await this.requireFood(householdId, draft.foodId);
    const created = await this.pantry.createItem(
      householdId,
      draft,
      createdById,
    );
    await this.privacy?.ensureController({
      householdId,
      moduleId: 'pantry',
      resourceType: PANTRY_ITEM_RESOURCE,
      resourceId: created.id,
      createdById,
    });
    await recordChange(this.audit, {
      actorUserId: createdById,
      action: 'CREATED',
      resourceType: 'pantry-item',
      resourceId: created.id,
      moduleId: 'pantry',
      householdId,
    });
    return created;
  }

  async updateItem(
    householdId: string,
    id: string,
    update: PantryItemUpdate,
    updatedById: string,
  ): Promise<PantryItemRecord> {
    const existing = await this.getItem(householdId, id, updatedById);
    if (update.foodId !== undefined) {
      await this.requireFood(householdId, update.foodId);
    }
    const next = convertUnitChange(existing, update);
    const item = await this.pantry.updateItem(
      householdId,
      id,
      next,
      updatedById,
    );
    if (item === null) {
      throw new PantryNotFoundError();
    }
    await recordChange(this.audit, {
      actorUserId: updatedById,
      action: 'UPDATED',
      resourceType: 'pantry-item',
      resourceId: item.id,
      moduleId: 'pantry',
      householdId,
    });
    return item;
  }

  async removeItem(
    householdId: string,
    id: string,
    updatedById: string,
  ): Promise<void> {
    await this.getItem(householdId, id, updatedById);
    const removed = await this.pantry.removeItem(householdId, id, updatedById);
    if (!removed) {
      throw new PantryNotFoundError();
    }
    await recordChange(this.audit, {
      actorUserId: updatedById,
      action: 'DELETED',
      resourceType: 'pantry-item',
      resourceId: id,
      moduleId: 'pantry',
      householdId,
    });
  }

  async consumeItem(
    householdId: string,
    id: string,
    request: PantryConsumeRequest,
    updatedById: string,
  ): Promise<PantryConsumeResult> {
    const item = await this.getItem(householdId, id, updatedById);
    const drawn = planConsumption([stockLine(item)], request);
    const items = await this.pantry.applyConsumption(
      householdId,
      drawn,
      updatedById,
    );
    await recordChange(this.audit, {
      actorUserId: updatedById,
      action: 'UPDATED',
      resourceType: 'pantry-item',
      resourceId: item.id,
      moduleId: 'pantry',
      householdId,
    });
    return consumeResult(item, request, drawn, items);
  }

  /**
   * Draws across every active row for one catalog food or one free-text name.
   * A free-text name does not consume a catalog-linked row with the same label.
   */
  async consumeHousehold(
    householdId: string,
    target: { foodId: string } | { name: string },
    request: PantryConsumeRequest,
    updatedById: string,
  ): Promise<PantryConsumeResult> {
    const stored = await this.pantry.listItems(householdId);
    const all = await this.visibleItems(householdId, stored, updatedById);
    const matched =
      'foodId' in target
        ? all.filter((item) => item.foodId === target.foodId)
        : all.filter(
            (item) =>
              item.foodId === null &&
              item.nameKey === pantryNameKey(target.name),
          );
    const first = matched[0];
    if (first === undefined) {
      throw new PantryNotFoundError();
    }
    const drawn = planConsumption(matched.map(stockLine), request);
    const items = await this.pantry.applyConsumption(
      householdId,
      drawn,
      updatedById,
    );
    await recordChange(this.audit, {
      actorUserId: updatedById,
      action: 'UPDATED',
      resourceType: 'pantry-item',
      resourceId: first.id,
      moduleId: 'pantry',
      householdId,
    });
    return consumeResult(first, request, drawn, items);
  }

  /**
   * Plans recipe or formula deductions against stock the caller can read.
   * Private rows the caller cannot see are omitted and are not named.
   */
  async previewRecipeDeduction(
    householdId: string,
    request: RecipeDeductionRequest,
    actorUserId: string,
  ): Promise<RecipeDeductionPlan> {
    const stock = await this.accessibleStock(
      householdId,
      actorUserId,
      'pantry:read',
    );
    return planRecipeDeduction(stock, request);
  }

  /**
   * Applies a previously planned deduction. Re-plans against current stock
   * the caller can write, then subtracts through `applyConsumption`.
   */
  async applyRecipeDeduction(
    householdId: string,
    request: RecipeDeductionRequest,
    actorUserId: string,
  ): Promise<RecipeDeductionPlan> {
    const stock = await this.accessibleStock(
      householdId,
      actorUserId,
      'pantry:write',
    );
    const plan = planRecipeDeduction(stock, request);
    if (plan.draws.length === 0) {
      return plan;
    }
    await this.pantry.applyConsumption(householdId, plan.draws, actorUserId);
    const drawnIds = [...new Set(plan.draws.map((draw) => draw.itemId))];
    for (const itemId of drawnIds) {
      await recordChange(this.audit, {
        actorUserId,
        action: 'UPDATED',
        resourceType: 'pantry-item',
        resourceId: itemId,
        moduleId: 'pantry',
        householdId,
      });
    }
    return plan;
  }

  /**
   * Adds bought shopping stock in one location. A repeated `eventId` is a
   * no-op. Other locations stay unchanged.
   */
  async restockFromPurchase(purchase: PantryRestockPurchase): Promise<void> {
    if (
      await this.pantry.hasRestockEvent(
        'shopping.item.purchased',
        purchase.eventId,
      )
    ) {
      return;
    }
    await this.pantry.ensureDefaultLocations(purchase.householdId);
    if (!purchase.restockRequested) {
      await this.pantry.applyPurchaseRestock({
        householdId: purchase.householdId,
        eventId: purchase.eventId,
        shoppingItemId: purchase.shoppingItemId,
        createdById: purchase.actorUserId,
        restockRequested: false,
        locationId: '',
        foodId: purchase.foodId,
        name: purchase.name,
        nameKey: pantryNameKey(purchase.name),
        quantity: purchase.quantity,
        unit: purchase.unit,
        expiresAt: purchase.expiryDate,
        mergeItemId: null,
        mergeQuantity: null,
      });
      return;
    }
    const locations = await this.pantry.listLocations(purchase.householdId);
    const items = await this.pantry.listItems(purchase.householdId);
    const matching = matchingStock(items, purchase.foodId, purchase.name);
    const locationId = resolveRestockLocationId({
      selectedLocationId: purchase.locationId,
      locations,
      matchingItems: matching,
    });
    const merge = compatibleStockInLocation(
      matching,
      locationId,
      purchase.unit,
    );
    const mergeQuantity =
      merge === null
        ? null
        : convertQuantity(purchase.quantity, purchase.unit, merge.unit);
    await this.pantry.applyPurchaseRestock({
      householdId: purchase.householdId,
      eventId: purchase.eventId,
      shoppingItemId: purchase.shoppingItemId,
      createdById: purchase.actorUserId,
      restockRequested: true,
      locationId,
      foodId: purchase.foodId,
      name: purchase.name,
      nameKey: pantryNameKey(purchase.name),
      quantity: canonicalDecimal(purchase.quantity),
      unit: purchase.unit,
      expiresAt: purchase.expiryDate,
      mergeItemId: merge === null ? null : merge.id,
      mergeQuantity,
    });
    await recordChange(this.audit, {
      actorUserId: purchase.actorUserId,
      action: merge === null ? 'CREATED' : 'UPDATED',
      resourceType: 'pantry-item',
      resourceId: merge === null ? purchase.shoppingItemId : merge.id,
      moduleId: 'pantry',
      householdId: purchase.householdId,
      context: 'AUTOMATED',
    });
  }

  /** Reverses the latest unreversed restock for that shopping item. */
  async reversePurchaseRestock(reversal: PantryRestockReversal): Promise<void> {
    if (
      await this.pantry.hasRestockEvent(
        'shopping.item.unpurchased',
        reversal.eventId,
      )
    ) {
      return;
    }
    await this.pantry.applyUnpurchaseRestock({
      householdId: reversal.householdId,
      eventId: reversal.eventId,
      shoppingItemId: reversal.shoppingItemId,
      actorUserId: reversal.actorUserId,
    });
  }

  async changeVisibility(
    householdId: string,
    id: string,
    actorUserId: string,
    householdRole: 'ADMIN' | 'MEMBER',
    visibility: HouseholdRecordVisibility,
    selectedUserIds: readonly string[] = [],
  ): Promise<PantryItemRecord> {
    const item = await this.getItem(householdId, id, actorUserId);
    const createdById = item.privacyControllerUserId ?? item.createdById;
    if (createdById === null || createdById.trim() === '') {
      throw new PantryNotFoundError();
    }
    if (this.privacy === undefined) {
      throw new Error('Pantry privacy controller is not available.');
    }
    await this.privacy.changeVisibility({
      actorUserId,
      householdId,
      householdRole,
      moduleId: 'pantry',
      resourceType: PANTRY_ITEM_RESOURCE,
      resourceId: item.id,
      createdById,
      visibility,
      selectedUserIds,
    });
    const saved = await this.pantry.setItemVisibility(
      householdId,
      id,
      visibility,
      actorUserId,
    );
    if (saved === null) {
      throw new PantryNotFoundError();
    }
    return saved;
  }

  private async accessibleStock(
    householdId: string,
    actorUserId: string,
    permission: 'pantry:read' | 'pantry:write',
  ): Promise<PantryItemRecord[]> {
    await this.pantry.ensureDefaultLocations(householdId);
    const stored = await this.pantry.listItems(householdId);
    return this.visibleItems(householdId, stored, actorUserId, permission);
  }

  private async visibleItems(
    householdId: string,
    items: readonly PantryItemRecord[],
    actorUserId?: string,
    permission: 'pantry:read' | 'pantry:write' = 'pantry:read',
  ): Promise<PantryItemRecord[]> {
    if (this.authorization === undefined || actorUserId === undefined) {
      return [...items];
    }
    return filterHouseholdRecords(this.authorization, {
      userId: actorUserId,
      householdId,
      moduleId: 'pantry',
      permission,
      resourceType: PANTRY_ITEM_RESOURCE,
      records: items,
    });
  }

  private async assertItemVisible(
    householdId: string,
    item: PantryItemRecord,
    actorUserId: string | undefined,
    permission: 'pantry:read' | 'pantry:write',
  ): Promise<void> {
    if (this.authorization === undefined || actorUserId === undefined) {
      return;
    }
    try {
      await assertCanAccessRecord(this.authorization, {
        userId: actorUserId,
        householdId,
        moduleId: 'pantry',
        permission,
        resourceType: PANTRY_ITEM_RESOURCE,
        resourceId: item.id,
        ownership: householdRecordOwnership(item),
      });
    } catch (error: unknown) {
      if (error instanceof RecordHiddenError) {
        throw new PantryNotFoundError();
      }
      throw error;
    }
  }

  private async requireFood(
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
        throw new PantryInputError('Food was not found.');
      }
      throw error;
    }
  }
}

function convertUnitChange(
  existing: PantryItemRecord,
  update: PantryItemUpdate,
): PantryItemUpdate {
  if (update.unit === undefined || update.quantity !== undefined) {
    return update;
  }
  try {
    const quantity = convertQuantity(
      existing.quantity,
      existing.unit,
      update.unit,
    );
    const lowStockThreshold =
      update.lowStockThreshold !== undefined ||
      existing.lowStockThreshold === null
        ? update.lowStockThreshold
        : convertQuantity(
            existing.lowStockThreshold,
            existing.unit,
            update.unit,
          );
    return {
      ...update,
      quantity,
      ...(lowStockThreshold === undefined ? {} : { lowStockThreshold }),
    };
  } catch (error: unknown) {
    if (error instanceof PantryUnitError) {
      throw new PantryUnitError(
        `Cannot store this quantity in ${update.unit} because it is not compatible with ${existing.unit}.`,
      );
    }
    throw error;
  }
}

function consumeResult(
  item: PantryItemRecord,
  request: PantryConsumeRequest,
  drawn: PantryDrawResponse[],
  items: PantryItemRecord[],
): PantryConsumeResult {
  return {
    groupKey: item.groupKey,
    foodId: item.foodId,
    name: item.name,
    requestedQuantity: request.quantity,
    requestedUnit: request.unit,
    drawn,
    items,
  };
}

function compareItems(left: PantryItemRecord, right: PantryItemRecord): number {
  return (
    left.locationSortOrder - right.locationSortOrder ||
    left.locationName.localeCompare(right.locationName) ||
    left.name.localeCompare(right.name) ||
    left.id.localeCompare(right.id)
  );
}
