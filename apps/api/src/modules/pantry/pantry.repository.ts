import { Injectable } from '@nestjs/common';
import type { PantryDomain } from '@vita/types';
import type { PantryDrawResponse } from '@vita/types';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { isUniqueConstraintError } from '../../repository/prisma-error.js';
import { whereNotDeleted } from '../../repository/where-active.js';
import {
  PANTRY_BELOW_ZERO_MESSAGE,
  PantryInputError,
  PantryLocationOccupiedError,
  PantryQuantityError,
} from './pantry.error.js';
import { assertMoveTarget, assertReparent } from './pantry-location-tree.js';
import {
  addDecimal,
  canonicalDecimal,
  compareDecimal,
  subtractDecimal,
} from './pantry-quantity.js';
import {
  DEFAULT_PANTRY_LOCATIONS,
  pantryGroupKey,
  type PantryItemDraft,
  type PantryItemRecord,
  type PantryItemUpdate,
  type PantryLocationDraft,
  type PantryLocationRecord,
  type PantryLocationUpdate,
} from './pantry.js';

const itemInclude = { location: true } satisfies Prisma.PantryItemInclude;

type ItemRow = Prisma.PantryItemGetPayload<{ include: typeof itemInclude }>;
type LocationRow = Prisma.PantryLocationGetPayload<Record<string, never>>;

@Injectable()
export class PantryRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Creates Pantry, Fridge, and Freezer when the household has no active
   * locations. Renamed or partly deleted defaults are left alone.
   */
  async ensureDefaultLocations(householdId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(CAST(hashtext(${`pantry-locations:${householdId}`}) AS bigint))
      `;
      const count = await tx.pantryLocation.count({
        where: whereNotDeleted({ householdId }),
      });
      if (count > 0) {
        return;
      }
      for (const location of DEFAULT_PANTRY_LOCATIONS) {
        await tx.pantryLocation.create({
          data: {
            householdId,
            name: location.name,
            sortOrder: location.sortOrder,
          },
        });
      }
    });
  }

  async listLocations(householdId: string): Promise<PantryLocationRecord[]> {
    const rows = await this.prisma.pantryLocation.findMany({
      where: whereNotDeleted({ householdId }),
    });
    return rows.map(toLocation);
  }

  async findLocation(
    householdId: string,
    id: string,
  ): Promise<PantryLocationRecord | null> {
    const row = await this.prisma.pantryLocation.findFirst({
      where: whereNotDeleted({ id, householdId }),
    });
    return row === null ? null : toLocation(row);
  }

  async createLocation(
    householdId: string,
    draft: PantryLocationDraft,
    createdById: string,
  ): Promise<PantryLocationRecord> {
    return this.prisma.$transaction(async (tx) => {
      if (draft.parentId !== null) {
        const parent = await tx.pantryLocation.findFirst({
          where: whereNotDeleted({ id: draft.parentId, householdId }),
        });
        if (parent === null) {
          throw new PantryInputError('Parent location was not found.');
        }
      }
      const sortOrder =
        draft.sortOrder ?? (await nextSortOrder(tx, householdId));
      const row = await tx.pantryLocation.create({
        data: {
          householdId,
          name: draft.name,
          sortOrder,
          parentId: draft.parentId,
          createdById,
          updatedById: createdById,
        },
      });
      return toLocation(row);
    });
  }

  async updateLocation(
    householdId: string,
    id: string,
    update: PantryLocationUpdate,
    updatedById: string,
  ): Promise<PantryLocationRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.pantryLocation.findMany({
        where: whereNotDeleted({ householdId }),
      });
      const existing = rows.find((row) => row.id === id);
      if (existing === undefined) {
        return null;
      }
      if (update.parentId !== undefined) {
        assertReparent(
          id,
          update.parentId,
          rows.map((row) => ({ id: row.id, parentId: row.parentId })),
        );
      }
      const row = await tx.pantryLocation.update({
        where: { id },
        data: {
          ...(update.name === undefined ? {} : { name: update.name }),
          ...(update.sortOrder === undefined
            ? {}
            : { sortOrder: update.sortOrder }),
          ...(update.parentId === undefined
            ? {}
            : { parentId: update.parentId }),
          updatedById,
        },
      });
      return toLocation(row);
    });
  }

  /**
   * Soft-deletes a location. Items and child locations move only when
   * `moveToLocationId` is set. Nothing is hard-deleted.
   */
  async deleteLocation(
    householdId: string,
    id: string,
    moveToLocationId: string | null,
    updatedById: string,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.pantryLocation.findMany({
        where: whereNotDeleted({ householdId }),
      });
      const existing = rows.find((row) => row.id === id);
      if (existing === undefined) {
        return false;
      }
      const parents = rows.map((row) => ({
        id: row.id,
        parentId: row.parentId,
      }));
      const childIds = rows
        .filter((row) => row.parentId === id)
        .map((row) => row.id);
      const items = await tx.pantryItem.findMany({
        where: whereNotDeleted({ householdId, locationId: id }),
        select: { id: true },
      });
      const occupied = childIds.length > 0 || items.length > 0;
      if (occupied && moveToLocationId === null) {
        throw new PantryLocationOccupiedError();
      }
      if (moveToLocationId !== null) {
        assertMoveTarget(id, moveToLocationId, parents);
        if (items.length > 0) {
          await tx.pantryItem.updateMany({
            where: { id: { in: items.map((item) => item.id) } },
            data: { locationId: moveToLocationId, updatedById },
          });
        }
        if (childIds.length > 0) {
          await tx.pantryLocation.updateMany({
            where: { id: { in: childIds } },
            data: { parentId: moveToLocationId, updatedById },
          });
        }
      }
      await tx.pantryLocation.update({
        where: { id },
        data: { deletedAt: new Date(), updatedById },
      });
      return true;
    });
  }

  async listItems(householdId: string): Promise<PantryItemRecord[]> {
    const rows = await this.prisma.pantryItem.findMany({
      where: whereNotDeleted({ householdId }),
      include: itemInclude,
    });
    return rows.map(toItem);
  }

  async findItem(
    householdId: string,
    id: string,
  ): Promise<PantryItemRecord | null> {
    const row = await this.prisma.pantryItem.findFirst({
      where: whereNotDeleted({ id, householdId }),
      include: itemInclude,
    });
    return row === null ? null : toItem(row);
  }

  async createItem(
    householdId: string,
    draft: PantryItemDraft,
    createdById: string,
  ): Promise<PantryItemRecord> {
    const location = await this.prisma.pantryLocation.findFirst({
      where: whereNotDeleted({ id: draft.locationId, householdId }),
    });
    if (location === null) {
      throw new PantryInputError('Pantry location was not found.');
    }
    const row = await this.prisma.pantryItem.create({
      data: {
        householdId,
        locationId: draft.locationId,
        foodId: draft.foodId,
        name: draft.name,
        nameKey: draft.nameKey,
        quantity: draft.quantity,
        unit: draft.unit,
        expiresAt: dateOnly(draft.expiresAt),
        lowStockThreshold: draft.lowStockThreshold,
        categories: [...draft.categories],
        createdById,
        updatedById: createdById,
        ownershipScope: 'HOUSEHOLD',
        visibility: 'HOUSEHOLD',
        privacyControllerUserId: createdById,
      },
      include: itemInclude,
    });
    return toItem(row);
  }

  async updateItem(
    householdId: string,
    id: string,
    update: PantryItemUpdate,
    updatedById: string,
  ): Promise<PantryItemRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.pantryItem.findFirst({
        where: whereNotDeleted({ id, householdId }),
      });
      if (existing === null) {
        return null;
      }
      if (update.locationId !== undefined) {
        const location = await tx.pantryLocation.findFirst({
          where: whereNotDeleted({ id: update.locationId, householdId }),
        });
        if (location === null) {
          throw new PantryInputError('Pantry location was not found.');
        }
      }
      const row = await tx.pantryItem.update({
        where: { id },
        data: { ...itemUpdate(update), updatedById },
        include: itemInclude,
      });
      return toItem(row);
    });
  }

  async setItemVisibility(
    householdId: string,
    id: string,
    visibility: PantryItemRecord['visibility'],
    updatedById: string,
  ): Promise<PantryItemRecord | null> {
    const existing = await this.prisma.pantryItem.findFirst({
      where: whereNotDeleted({ id, householdId }),
    });
    if (existing === null) {
      return null;
    }
    const row = await this.prisma.pantryItem.update({
      where: { id: existing.id },
      data: { visibility, updatedById },
      include: itemInclude,
    });
    return toItem(row);
  }

  async removeItem(
    householdId: string,
    id: string,
    updatedById: string,
  ): Promise<boolean> {
    const existing = await this.prisma.pantryItem.findFirst({
      where: whereNotDeleted({ id, householdId }),
    });
    if (existing === null) {
      return false;
    }
    await this.prisma.pantryItem.update({
      where: { id },
      data: { deletedAt: new Date(), updatedById },
    });
    return true;
  }

  /**
   * Subtracts each draw under a row lock. A concurrent consume that would
   * cross zero rolls the transaction back.
   */
  async applyConsumption(
    householdId: string,
    draws: readonly PantryDrawResponse[],
    updatedById: string,
  ): Promise<PantryItemRecord[]> {
    if (draws.length === 0) {
      return [];
    }
    return this.prisma.$transaction(async (tx) => {
      for (const draw of draws) {
        const locked = await tx.$queryRaw<Array<{ quantity: string }>>(
          Prisma.sql`
            SELECT "quantity"::text AS "quantity"
            FROM "PantryItem"
            WHERE "id" = CAST(${draw.itemId} AS uuid)
              AND "householdId" = CAST(${householdId} AS uuid)
              AND "deletedAt" IS NULL
            FOR UPDATE
          `,
        );
        const row = locked[0];
        if (row === undefined) {
          throw new PantryQuantityError(PANTRY_BELOW_ZERO_MESSAGE);
        }
        const stored = canonicalDecimal(textQuantity(row.quantity));
        if (compareDecimal(stored, draw.quantity) < 0) {
          throw new PantryQuantityError(PANTRY_BELOW_ZERO_MESSAGE);
        }
        await tx.pantryItem.update({
          where: { id: draw.itemId },
          data: {
            quantity: subtractDecimal(stored, draw.quantity),
            updatedById,
          },
        });
      }
      const ids = [...new Set(draws.map((draw) => draw.itemId))];
      const rows = await tx.pantryItem.findMany({
        where: { id: { in: ids }, householdId },
        include: itemInclude,
      });
      const byId = new Map(rows.map((row) => [row.id, row]));
      return ids.map((id) => {
        const row = byId.get(id);
        if (row === undefined) {
          throw new Error(`Pantry item ${id} disappeared during consume.`);
        }
        return toItem(row);
      });
    });
  }

  async hasRestockEvent(eventName: string, eventId: string): Promise<boolean> {
    const row = await this.prisma.pantryRestockEvent.findUnique({
      where: { eventName_eventId: { eventName, eventId } },
    });
    return row !== null;
  }

  /**
   * Records the event and applies the stock change in one transaction.
   * A duplicate eventId returns false and leaves stock unchanged.
   */
  async applyPurchaseRestock(input: {
    householdId: string;
    eventId: string;
    shoppingItemId: string;
    createdById: string;
    restockRequested: boolean;
    locationId: string;
    foodId: string | null;
    name: string;
    nameKey: string;
    quantity: string;
    unit: string;
    expiresAt: string | null;
    mergeItemId: string | null;
    mergeQuantity: string | null;
  }): Promise<boolean> {
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.pantryRestockEvent.create({
          data: {
            householdId: input.householdId,
            eventName: 'shopping.item.purchased',
            eventId: input.eventId,
            shoppingItemId: input.shoppingItemId,
          },
        });
        if (!input.restockRequested) {
          return;
        }
        let pantryItemId: string;
        let quantityAdded: string;
        let unit: string;
        let createdItem = false;
        if (input.mergeItemId !== null && input.mergeQuantity !== null) {
          const existing = await tx.pantryItem.findFirst({
            where: whereNotDeleted({
              id: input.mergeItemId,
              householdId: input.householdId,
            }),
          });
          if (existing === null) {
            throw new Error('Pantry item to merge was not found.');
          }
          quantityAdded = canonicalDecimal(input.mergeQuantity);
          unit = existing.unit;
          await tx.pantryItem.update({
            where: { id: existing.id },
            data: {
              quantity: addDecimal(
                canonicalDecimal(existing.quantity.toString()),
                quantityAdded,
              ),
              ...(input.expiresAt === null
                ? {}
                : { expiresAt: dateOnly(input.expiresAt) }),
              updatedById: input.createdById,
            },
          });
          pantryItemId = existing.id;
        } else {
          const created = await tx.pantryItem.create({
            data: {
              householdId: input.householdId,
              locationId: input.locationId,
              foodId: input.foodId,
              name: input.name,
              nameKey: input.nameKey,
              quantity: canonicalDecimal(input.quantity),
              unit: input.unit,
              expiresAt: dateOnly(input.expiresAt),
              categories: ['food'],
              createdById: input.createdById,
              updatedById: input.createdById,
            },
          });
          pantryItemId = created.id;
          quantityAdded = canonicalDecimal(input.quantity);
          unit = input.unit;
          createdItem = true;
        }
        await tx.pantryRestockAddition.create({
          data: {
            householdId: input.householdId,
            purchaseEventId: input.eventId,
            shoppingItemId: input.shoppingItemId,
            pantryItemId,
            locationId: input.locationId,
            quantityAdded,
            unit,
            createdItem,
          },
        });
      });
      return true;
    } catch (error: unknown) {
      if (isUniqueConstraintError(error)) {
        return false;
      }
      throw error;
    }
  }

  async applyUnpurchaseRestock(input: {
    householdId: string;
    eventId: string;
    shoppingItemId: string;
    actorUserId: string;
  }): Promise<boolean> {
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.pantryRestockEvent.create({
          data: {
            householdId: input.householdId,
            eventName: 'shopping.item.unpurchased',
            eventId: input.eventId,
            shoppingItemId: input.shoppingItemId,
          },
        });
        const addition = await tx.pantryRestockAddition.findFirst({
          where: {
            householdId: input.householdId,
            shoppingItemId: input.shoppingItemId,
            reversedAt: null,
          },
          orderBy: { createdAt: 'desc' },
        });
        if (addition === null) {
          return;
        }
        const item = await tx.pantryItem.findFirst({
          where: whereNotDeleted({
            id: addition.pantryItemId,
            householdId: input.householdId,
          }),
        });
        if (item !== null) {
          const current = canonicalDecimal(item.quantity.toString());
          const added = canonicalDecimal(addition.quantityAdded.toString());
          const next =
            compareDecimal(current, added) < 0
              ? '0'
              : subtractDecimal(current, added);
          if (addition.createdItem && compareDecimal(next, '0') === 0) {
            await tx.pantryItem.update({
              where: { id: item.id },
              data: {
                quantity: next,
                deletedAt: new Date(),
                updatedById: input.actorUserId,
              },
            });
          } else {
            await tx.pantryItem.update({
              where: { id: item.id },
              data: { quantity: next, updatedById: input.actorUserId },
            });
          }
        }
        await tx.pantryRestockAddition.update({
          where: { id: addition.id },
          data: { reversedAt: new Date() },
        });
      });
      return true;
    } catch (error: unknown) {
      if (isUniqueConstraintError(error)) {
        return false;
      }
      throw error;
    }
  }
}

async function nextSortOrder(
  tx: Prisma.TransactionClient,
  householdId: string,
): Promise<number> {
  const aggregate = await tx.pantryLocation.aggregate({
    where: whereNotDeleted({ householdId }),
    _max: { sortOrder: true },
  });
  const max = aggregate._max.sortOrder;
  return max === null ? 0 : max + 1;
}

function itemUpdate(update: PantryItemUpdate): Prisma.PantryItemUpdateInput {
  const data: Prisma.PantryItemUpdateInput = {};
  if (update.locationId !== undefined) {
    data.location = { connect: { id: update.locationId } };
  }
  if (update.foodId !== undefined) {
    data.foodId = update.foodId;
  }
  if (update.name !== undefined) {
    data.name = update.name;
  }
  if (update.nameKey !== undefined) {
    data.nameKey = update.nameKey;
  }
  if (update.quantity !== undefined) {
    data.quantity = update.quantity;
  }
  if (update.unit !== undefined) {
    data.unit = update.unit;
  }
  if (update.expiresAt !== undefined) {
    data.expiresAt = dateOnly(update.expiresAt);
  }
  if (update.lowStockThreshold !== undefined) {
    data.lowStockThreshold = update.lowStockThreshold;
  }
  if (update.categories !== undefined) {
    data.categories = [...update.categories];
  }
  return data;
}

function toLocation(row: LocationRow): PantryLocationRecord {
  return {
    id: row.id,
    householdId: row.householdId,
    name: row.name,
    sortOrder: row.sortOrder,
    parentId: row.parentId,
    createdById: row.createdById,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toItem(row: ItemRow): PantryItemRecord {
  const quantity = canonicalDecimal(row.quantity.toString());
  const nameKey = row.nameKey;
  return {
    id: row.id,
    householdId: row.householdId,
    locationId: row.locationId,
    locationName: row.location.name,
    locationSortOrder: row.location.sortOrder,
    foodId: row.foodId,
    name: row.name,
    nameKey,
    groupKey: pantryGroupKey(row.foodId, nameKey),
    quantity,
    unit: row.unit,
    expiresAt: isoDate(row.expiresAt),
    lowStockThreshold:
      row.lowStockThreshold === null
        ? null
        : canonicalDecimal(row.lowStockThreshold.toString()),
    categories: categoriesOf(row.categories),
    createdById: row.createdById,
    ownershipScope: row.ownershipScope,
    visibility: row.visibility,
    privacyControllerUserId: row.privacyControllerUserId,
    sensitivity: row.sensitivity,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function categoriesOf(values: readonly string[]): PantryDomain[] {
  return values.map((value) => {
    if (
      value !== 'food' &&
      value !== 'apothecary' &&
      value !== 'cleaning' &&
      value !== 'brewing' &&
      value !== 'supplement'
    ) {
      throw new Error(`Pantry category "${value}" is not supported.`);
    }
    return value;
  });
}

function dateOnly(iso: string | null): Date | null {
  if (iso === null) {
    return null;
  }
  return new Date(`${iso}T00:00:00.000Z`);
}

function isoDate(value: Date | null): string | null {
  if (value === null) {
    return null;
  }
  return value.toISOString().slice(0, 10);
}

function textQuantity(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value.toString();
  }
  if (
    value !== null &&
    typeof value === 'object' &&
    'toString' in value &&
    typeof value.toString === 'function'
  ) {
    return value.toString();
  }
  throw new Error('Pantry quantity could not be read.');
}
