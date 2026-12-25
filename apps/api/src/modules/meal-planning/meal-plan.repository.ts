import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { whereNotDeleted } from '../../repository/where-active.js';
import {
  MealPlanInputError,
  MealSlotInUseError,
  SLOT_NAME_TAKEN,
} from './meal-plan.error.js';
import {
  DEFAULT_MEAL_SLOTS,
  type MealPlanEntryDraft,
  type MealPlanEntryRecord,
  type MealPlanEntryUpdate,
  type MealSlotDraft,
  type MealSlotRecord,
  type MealSlotUpdate,
} from './meal-plan.js';

const entryInclude = { slot: true } satisfies Prisma.MealPlanEntryInclude;

type EntryRow = Prisma.MealPlanEntryGetPayload<{
  include: typeof entryInclude;
}>;
type SlotRow = Prisma.MealSlotGetPayload<Record<string, never>>;

@Injectable()
export class MealPlanRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Creates Breakfast, Lunch, Dinner, and Snacks when the household has no
   * active slots. Renamed or partly deleted defaults are left alone.
   */
  async ensureDefaultSlots(householdId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(CAST(hashtext(${`meal-slots:${householdId}`}) AS bigint))
      `;
      const count = await tx.mealSlot.count({
        where: whereNotDeleted({ householdId }),
      });
      if (count > 0) {
        return;
      }
      for (const slot of DEFAULT_MEAL_SLOTS) {
        await tx.mealSlot.create({
          data: {
            householdId,
            name: slot.name,
            sortOrder: slot.sortOrder,
          },
        });
      }
    });
  }

  async listSlots(householdId: string): Promise<MealSlotRecord[]> {
    const rows = await this.prisma.mealSlot.findMany({
      where: whereNotDeleted({ householdId }),
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toSlot);
  }

  async findSlot(
    householdId: string,
    id: string,
  ): Promise<MealSlotRecord | null> {
    const row = await this.prisma.mealSlot.findFirst({
      where: whereNotDeleted({ id, householdId }),
    });
    return row === null ? null : toSlot(row);
  }

  async createSlot(
    householdId: string,
    draft: MealSlotDraft,
    createdById: string,
  ): Promise<MealSlotRecord> {
    return this.prisma.$transaction(async (tx) => {
      await assertSlotName(tx, householdId, draft.name);
      const sortOrder =
        draft.sortOrder ?? (await nextSortOrder(tx, householdId));
      const row = await tx.mealSlot.create({
        data: {
          householdId,
          name: draft.name,
          sortOrder,
          createdById,
          updatedById: createdById,
        },
      });
      return toSlot(row);
    });
  }

  async updateSlot(
    householdId: string,
    id: string,
    update: MealSlotUpdate,
    updatedById: string,
  ): Promise<MealSlotRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.mealSlot.findFirst({
        where: whereNotDeleted({ id, householdId }),
      });
      if (existing === null) {
        return null;
      }
      if (update.name !== undefined) {
        await assertSlotName(tx, householdId, update.name, id);
      }
      const row = await tx.mealSlot.update({
        where: { id: existing.id },
        data: {
          ...(update.name === undefined ? {} : { name: update.name }),
          ...(update.sortOrder === undefined
            ? {}
            : { sortOrder: update.sortOrder }),
          updatedById,
        },
      });
      return toSlot(row);
    });
  }

  /**
   * Soft-deletes a slot that has no active meals. Entries are not removed
   * and are not moved. A slot that still has meals is left in place.
   */
  async deleteSlot(
    householdId: string,
    id: string,
    updatedById: string,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.mealSlot.findFirst({
        where: whereNotDeleted({ id, householdId }),
      });
      if (existing === null) {
        return false;
      }
      const meals = await tx.mealPlanEntry.count({
        where: whereNotDeleted({ householdId, slotId: id }),
      });
      if (meals > 0) {
        throw new MealSlotInUseError();
      }
      await tx.mealSlot.update({
        where: { id: existing.id },
        data: { deletedAt: new Date(), updatedById },
      });
      return true;
    });
  }

  async listEntries(
    householdId: string,
    start: string,
    end: string,
  ): Promise<MealPlanEntryRecord[]> {
    const rows = await this.prisma.mealPlanEntry.findMany({
      where: whereNotDeleted({
        householdId,
        date: { gte: dateOnly(start), lte: dateOnly(end) },
      }),
      include: entryInclude,
    });
    return rows.map(toEntry).sort(compareEntries);
  }

  async listAllEntries(householdId: string): Promise<MealPlanEntryRecord[]> {
    const rows = await this.prisma.mealPlanEntry.findMany({
      where: whereNotDeleted({ householdId }),
      include: entryInclude,
    });
    return rows.map(toEntry).sort(compareEntries);
  }

  async findEntry(
    householdId: string,
    id: string,
  ): Promise<MealPlanEntryRecord | null> {
    const row = await this.prisma.mealPlanEntry.findFirst({
      where: whereNotDeleted({ id, householdId }),
      include: entryInclude,
    });
    return row === null ? null : toEntry(row);
  }

  async createEntry(
    householdId: string,
    draft: MealPlanEntryDraft,
    createdById: string,
  ): Promise<MealPlanEntryRecord> {
    const row = await this.prisma.mealPlanEntry.create({
      data: entryData(householdId, draft, createdById),
      include: entryInclude,
    });
    return toEntry(row);
  }

  /**
   * Inserts copies and does not update or delete rows already stored.
   * One failed insert rolls the whole copy back.
   */
  async createEntries(
    householdId: string,
    drafts: readonly MealPlanEntryDraft[],
    createdById: string,
  ): Promise<MealPlanEntryRecord[]> {
    return this.prisma.$transaction(async (tx) => {
      const created: MealPlanEntryRecord[] = [];
      for (const draft of drafts) {
        const row = await tx.mealPlanEntry.create({
          data: entryData(householdId, draft, createdById),
          include: entryInclude,
        });
        created.push(toEntry(row));
      }
      return created;
    });
  }

  async setEntryVisibility(
    householdId: string,
    id: string,
    visibility: MealPlanEntryRecord['visibility'],
    updatedById: string,
  ): Promise<MealPlanEntryRecord | null> {
    const existing = await this.prisma.mealPlanEntry.findFirst({
      where: whereNotDeleted({ id, householdId }),
    });
    if (existing === null) {
      return null;
    }
    const row = await this.prisma.mealPlanEntry.update({
      where: { id: existing.id },
      data: { visibility, updatedById },
      include: entryInclude,
    });
    return toEntry(row);
  }

  async updateEntry(
    householdId: string,
    id: string,
    update: MealPlanEntryUpdate,
    updatedById: string,
  ): Promise<MealPlanEntryRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.mealPlanEntry.findFirst({
        where: whereNotDeleted({ id, householdId }),
      });
      if (existing === null) {
        return null;
      }
      const row = await tx.mealPlanEntry.update({
        where: { id: existing.id },
        data: { ...entryUpdate(update), updatedById },
        include: entryInclude,
      });
      return toEntry(row);
    });
  }

  async deleteEntry(
    householdId: string,
    id: string,
    updatedById: string,
  ): Promise<boolean> {
    const existing = await this.prisma.mealPlanEntry.findFirst({
      where: whereNotDeleted({ id, householdId }),
    });
    if (existing === null) {
      return false;
    }
    await this.prisma.mealPlanEntry.update({
      where: { id: existing.id },
      data: { deletedAt: new Date(), updatedById },
    });
    return true;
  }
}

function entryData(
  householdId: string,
  draft: MealPlanEntryDraft,
  createdById: string,
): Prisma.MealPlanEntryUncheckedCreateInput {
  return {
    householdId,
    date: dateOnly(draft.date),
    slotId: draft.slotId,
    recipeId: draft.recipeId,
    title: draft.title,
    servings: draft.servings,
    note: draft.note,
    createdById,
    updatedById: createdById,
    ownershipScope: 'HOUSEHOLD',
    visibility: 'HOUSEHOLD',
    privacyControllerUserId: createdById,
  };
}

function entryUpdate(
  update: MealPlanEntryUpdate,
): Prisma.MealPlanEntryUncheckedUpdateInput {
  const data: Prisma.MealPlanEntryUncheckedUpdateInput = {};
  if (update.date !== undefined) {
    data.date = dateOnly(update.date);
  }
  if (update.slotId !== undefined) {
    data.slotId = update.slotId;
  }
  if (update.recipeId !== undefined) {
    data.recipeId = update.recipeId;
  }
  if (update.title !== undefined) {
    data.title = update.title;
  }
  if (update.servings !== undefined) {
    data.servings = update.servings;
  }
  if (update.note !== undefined) {
    data.note = update.note;
  }
  return data;
}

async function assertSlotName(
  tx: Prisma.TransactionClient,
  householdId: string,
  name: string,
  exceptId?: string,
): Promise<void> {
  const key = name.toLowerCase();
  const rows = await tx.mealSlot.findMany({
    where: whereNotDeleted({ householdId }),
    select: { id: true, name: true },
  });
  const taken = rows.some(
    (row) => row.id !== exceptId && row.name.toLowerCase() === key,
  );
  if (taken) {
    throw new MealPlanInputError(SLOT_NAME_TAKEN);
  }
}

async function nextSortOrder(
  tx: Prisma.TransactionClient,
  householdId: string,
): Promise<number> {
  const aggregate = await tx.mealSlot.aggregate({
    where: whereNotDeleted({ householdId }),
    _max: { sortOrder: true },
  });
  const max = aggregate._max.sortOrder;
  return max === null ? 0 : max + 1;
}

function compareEntries(
  left: MealPlanEntryRecord,
  right: MealPlanEntryRecord,
): number {
  if (left.date !== right.date) {
    return left.date < right.date ? -1 : 1;
  }
  if (left.slotSortOrder !== right.slotSortOrder) {
    return left.slotSortOrder - right.slotSortOrder;
  }
  const created = left.createdAt.getTime() - right.createdAt.getTime();
  if (created !== 0) {
    return created;
  }
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

function toSlot(row: SlotRow): MealSlotRecord {
  return {
    id: row.id,
    householdId: row.householdId,
    name: row.name,
    sortOrder: row.sortOrder,
    createdById: row.createdById,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toEntry(row: EntryRow): MealPlanEntryRecord {
  return {
    id: row.id,
    householdId: row.householdId,
    date: isoDate(row.date),
    slotId: row.slotId,
    slotSortOrder: row.slot.sortOrder,
    recipeId: row.recipeId,
    title: row.title,
    servings: textQuantity(row.servings),
    note: row.note,
    createdById: row.createdById,
    ownershipScope: row.ownershipScope,
    visibility: row.visibility,
    privacyControllerUserId: row.privacyControllerUserId,
    sensitivity: row.sensitivity,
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
  throw new Error('Meal plan servings could not be read.');
}
