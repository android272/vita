import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { whereNotDeleted } from '../../repository/where-active.js';
import type {
  ShoppingItemDraft,
  ShoppingItemRecord,
  ShoppingItemUpdate,
  ShoppingListDraft,
  ShoppingListRecord,
  ShoppingListUpdate,
  ShoppingStorePreferenceRecord,
} from './shopping.js';

const itemInclude = {
  visibleUsers: true,
} satisfies Prisma.ShoppingItemInclude;

type ItemRow = Prisma.ShoppingItemGetPayload<{ include: typeof itemInclude }>;
type ListRow = Prisma.ShoppingListGetPayload<Record<string, never>>;

@Injectable()
export class ShoppingRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listLists(householdId: string): Promise<ShoppingListRecord[]> {
    const rows = await this.prisma.shoppingList.findMany({
      where: whereNotDeleted({ householdId }),
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toList);
  }

  async findList(
    householdId: string,
    id: string,
  ): Promise<ShoppingListRecord | null> {
    const row = await this.prisma.shoppingList.findFirst({
      where: whereNotDeleted({ id, householdId }),
    });
    return row === null ? null : toList(row);
  }

  async createList(
    householdId: string,
    draft: ShoppingListDraft,
    createdById: string,
  ): Promise<ShoppingListRecord> {
    const row = await this.prisma.shoppingList.create({
      data: {
        householdId,
        name: draft.name,
        createdById,
        updatedById: createdById,
      },
    });
    return toList(row);
  }

  async updateList(
    householdId: string,
    id: string,
    update: ShoppingListUpdate,
    updatedById: string,
  ): Promise<ShoppingListRecord | null> {
    const existing = await this.findList(householdId, id);
    if (existing === null) {
      return null;
    }
    const row = await this.prisma.shoppingList.update({
      where: { id },
      data: {
        ...(update.name === undefined ? {} : { name: update.name }),
        updatedById,
      },
    });
    return toList(row);
  }

  async deleteList(
    householdId: string,
    id: string,
    updatedById: string,
  ): Promise<boolean> {
    const existing = await this.findList(householdId, id);
    if (existing === null) {
      return false;
    }
    await this.prisma.shoppingList.update({
      where: { id },
      data: { deletedAt: new Date(), updatedById },
    });
    return true;
  }

  async listItems(
    householdId: string,
    listId: string,
  ): Promise<ShoppingItemRecord[]> {
    const rows = await this.prisma.shoppingItem.findMany({
      where: whereNotDeleted({ householdId, listId }),
      include: itemInclude,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toItem);
  }

  async findItem(
    householdId: string,
    id: string,
  ): Promise<ShoppingItemRecord | null> {
    const row = await this.prisma.shoppingItem.findFirst({
      where: whereNotDeleted({ id, householdId }),
      include: itemInclude,
    });
    return row === null ? null : toItem(row);
  }

  async createItem(
    householdId: string,
    draft: ShoppingItemDraft,
    createdBy: string,
  ): Promise<ShoppingItemRecord> {
    const row = await this.prisma.shoppingItem.create({
      data: {
        householdId,
        listId: draft.listId,
        foodId: draft.foodId,
        name: draft.name,
        nameKey: draft.nameKey,
        quantity: draft.quantity,
        unit: draft.unit,
        source: draft.source,
        sourceModule: draft.sourceModule,
        store: draft.store,
        category: draft.category,
        visibility: draft.visibility,
        ownershipScope: 'HOUSEHOLD',
        privacyControllerUserId: createdBy,
        createdBy,
        updatedById: createdBy,
        generationStart:
          draft.generationStart === undefined || draft.generationStart === null
            ? null
            : dateOnly(draft.generationStart),
        generationEnd:
          draft.generationEnd === undefined || draft.generationEnd === null
            ? null
            : dateOnly(draft.generationEnd),
        visibleUsers: {
          create: draft.visibleUserIds.map((userId) => ({ userId })),
        },
      },
      include: itemInclude,
    });
    return toItem(row);
  }

  async updateItem(
    householdId: string,
    id: string,
    update: ShoppingItemUpdate,
    updatedById: string,
  ): Promise<ShoppingItemRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.shoppingItem.findFirst({
        where: whereNotDeleted({ id, householdId }),
      });
      if (existing === null) {
        return null;
      }
      if (update.visibleUserIds !== undefined) {
        await tx.shoppingItemVisibleUser.deleteMany({ where: { itemId: id } });
        if (update.visibleUserIds.length > 0) {
          await tx.shoppingItemVisibleUser.createMany({
            data: update.visibleUserIds.map((userId) => ({
              itemId: id,
              userId,
            })),
          });
        }
      }
      const row = await tx.shoppingItem.update({
        where: { id },
        data: { ...itemUpdateData(update), updatedById },
        include: itemInclude,
      });
      return toItem(row);
    });
  }

  async setChecked(
    householdId: string,
    id: string,
    checked: boolean,
    userId: string,
  ): Promise<ShoppingItemRecord | null> {
    const existing = await this.findItem(householdId, id);
    if (existing === null) {
      return null;
    }
    const row = await this.prisma.shoppingItem.update({
      where: { id },
      data: checked
        ? {
            checked: true,
            checkedBy: userId,
            checkedAt: new Date(),
            updatedById: userId,
          }
        : {
            checked: false,
            checkedBy: null,
            checkedAt: null,
            updatedById: userId,
          },
      include: itemInclude,
    });
    return toItem(row);
  }

  async deleteItem(
    householdId: string,
    id: string,
    updatedById: string,
  ): Promise<boolean> {
    const existing = await this.findItem(householdId, id);
    if (existing === null) {
      return false;
    }
    await this.prisma.shoppingItem.update({
      where: { id },
      data: { deletedAt: new Date(), updatedById },
    });
    return true;
  }

  async deleteItems(
    ids: readonly string[],
    updatedById: string,
  ): Promise<void> {
    if (ids.length === 0) {
      return;
    }
    await this.prisma.shoppingItem.updateMany({
      where: { id: { in: [...ids] }, deletedAt: null },
      data: { deletedAt: new Date(), updatedById },
    });
  }

  async listPreferences(
    householdId: string,
  ): Promise<ShoppingStorePreferenceRecord[]> {
    const rows = await this.prisma.shoppingStorePreference.findMany({
      where: { householdId },
    });
    return rows.map((row) => ({
      kind: row.kind,
      matchKey: row.matchKey,
      store: row.store,
    }));
  }

  async upsertPreferences(
    householdId: string,
    writes: readonly ShoppingStorePreferenceRecord[],
  ): Promise<void> {
    for (const write of writes) {
      await this.prisma.shoppingStorePreference.upsert({
        where: {
          householdId_kind_matchKey: {
            householdId,
            kind: write.kind,
            matchKey: write.matchKey,
          },
        },
        create: {
          householdId,
          kind: write.kind,
          matchKey: write.matchKey,
          store: write.store,
        },
        update: { store: write.store },
      });
    }
  }
}

function toList(row: ListRow): ShoppingListRecord {
  return {
    id: row.id,
    householdId: row.householdId,
    name: row.name,
    createdById: row.createdById,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toItem(row: ItemRow): ShoppingItemRecord {
  return {
    id: row.id,
    householdId: row.householdId,
    listId: row.listId,
    foodId: row.foodId,
    name: row.name,
    nameKey: row.nameKey,
    quantity: row.quantity === null ? null : row.quantity.toString(),
    unit: row.unit,
    checked: row.checked,
    checkedBy: row.checkedBy,
    checkedAt: row.checkedAt,
    source: row.source,
    sourceModule: row.sourceModule,
    store: row.store,
    category: row.category,
    visibility: row.visibility,
    visibleUserIds: row.visibleUsers.map((entry) => entry.userId),
    createdBy: row.createdBy,
    ownershipScope: row.ownershipScope,
    privacyControllerUserId: row.privacyControllerUserId,
    sensitivity: row.sensitivity,
    generationStart:
      row.generationStart === null ? null : isoDate(row.generationStart),
    generationEnd:
      row.generationEnd === null ? null : isoDate(row.generationEnd),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function dateOnly(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

function isoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function itemUpdateData(
  update: ShoppingItemUpdate,
): Prisma.ShoppingItemUpdateInput {
  return {
    ...(update.foodId === undefined ? {} : { foodId: update.foodId }),
    ...(update.name === undefined ? {} : { name: update.name }),
    ...(update.nameKey === undefined ? {} : { nameKey: update.nameKey }),
    ...(update.quantity === undefined ? {} : { quantity: update.quantity }),
    ...(update.unit === undefined ? {} : { unit: update.unit }),
    ...(update.store === undefined ? {} : { store: update.store }),
    ...(update.category === undefined ? {} : { category: update.category }),
    ...(update.visibility === undefined
      ? {}
      : { visibility: update.visibility }),
  };
}
