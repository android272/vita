import { Injectable, Optional } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuditActor } from '../audit/audit-types.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { InstanceSettingRepository } from '../repository/instance-setting.repository.js';
import {
  tryWithReferenceImportRunLock,
  withReferenceImportRunLockHeld,
} from '../reference-data/pipeline/reference-import-lock.js';
import {
  combineLinkedFoodProfile,
  DEFAULT_LINKED_FOOD_SOURCE_PRIORITY,
  isLinkedFoodMemberSource,
  LINKED_FOOD_PRIORITY_SETTING_KEY,
  LINKED_FOOD_REBUILD_BATCH,
  LINKED_FOOD_REBUILD_PENDING_SETTING_KEY,
  LINKED_FOOD_REBUILD_STATUS_SETTING_KEY,
  LINKED_FOOD_WITHDRAWN_SETTING_KEY,
  parseLinkedFoodSourcePriority,
  parseWithdrawnSources,
  type CombineMember,
  type LinkedFoodMemberSource,
} from './linked-food-combine.js';
import {
  LinkedFoodBusyError,
  LinkedFoodConflictError,
  LinkedFoodError,
  LinkedFoodNotFoundError,
  LinkedFoodUnavailableError,
} from './linked-food.errors.js';
import { toLinkedFoodRecord } from './linked-food-record.js';
import type { FoodRecord } from '@vita/types';

export interface LinkedFoodActor {
  actor: AuditActor;
  context: 'ADMIN' | 'AUTOMATED' | 'DIRECT';
}

export interface LinkedFoodRebuildResult {
  linkedFoodCount: number;
  rebuiltCount: number;
  unchangedCount: number;
  unavailableCount: number;
}

export interface LinkedFoodStatus {
  priority: LinkedFoodMemberSource[];
  withdrawnSources: LinkedFoodMemberSource[];
  linkedFoodCount: number;
  lastRebuild: LinkedFoodRebuildStatus | null;
}

export interface LinkedFoodRebuildStatus {
  state: 'idle' | 'running' | 'succeeded' | 'failed';
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
  result: LinkedFoodRebuildResult | null;
}

const SYSTEM_ACTOR: LinkedFoodActor = {
  actor: { userId: null, kind: 'SYSTEM', process: 'linked-food' },
  context: 'AUTOMATED',
};

@Injectable()
export class LinkedFoodService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: InstanceSettingRepository,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async status(): Promise<LinkedFoodStatus> {
    const [priority, withdrawnSources, linkedFoodCount, lastRebuild] =
      await Promise.all([
        this.readPriority(),
        this.readWithdrawn(),
        this.prisma.linkedFood.count(),
        this.readRebuildStatus(),
      ]);
    return { priority, withdrawnSources, linkedFoodCount, lastRebuild };
  }

  async getFoodRecord(id: string): Promise<FoodRecord | null> {
    const linked = await this.prisma.linkedFood.findUnique({
      where: { id },
      include: linkedFoodInclude,
    });
    if (linked === null) {
      return null;
    }
    const withdrawn = await this.readWithdrawn();
    const available = linked.members.filter(
      (member) => !withdrawn.includes(member.source as LinkedFoodMemberSource),
    );
    if (available.length === 0) {
      throw new LinkedFoodUnavailableError(id);
    }
    return toLinkedFoodRecord(linked);
  }

  async isLinkedFoodId(id: string): Promise<boolean> {
    const linked = await this.prisma.linkedFood.findUnique({
      where: { id },
      select: { id: true },
    });
    return linked !== null;
  }

  async link(
    foodIds: readonly string[],
    actor: LinkedFoodActor = SYSTEM_ACTOR,
    options: { lockAlreadyHeld?: boolean } = {},
  ): Promise<{ linkedFoodId: string; created: boolean }> {
    if (foodIds.length < 2) {
      throw new LinkedFoodError('Linking needs at least two food ids.');
    }
    const uniqueIds = [...new Set(foodIds)];
    if (uniqueIds.length !== foodIds.length) {
      throw new LinkedFoodError('Linking needs distinct food ids.');
    }
    return this.withLock(options.lockAlreadyHeld === true, async () => {
      const foods = await this.loadLinkableFoods(uniqueIds);
      const memberships = await this.prisma.linkedFoodMember.findMany({
        where: { foodId: { in: uniqueIds } },
      });
      const linkedIds = [
        ...new Set(memberships.map((member) => member.linkedFoodId)),
      ];
      if (linkedIds.length > 1) {
        throw new LinkedFoodConflictError(
          'Those foods already belong to different combined foods.',
        );
      }
      const existingId = linkedIds[0];
      if (existingId !== undefined) {
        const members = await this.prisma.linkedFoodMember.findMany({
          where: { linkedFoodId: existingId },
        });
        const memberFoodIds = new Set(members.map((member) => member.foodId));
        const missing = uniqueIds.filter((id) => !memberFoodIds.has(id));
        if (missing.length === 0) {
          return { linkedFoodId: existingId, created: false };
        }
        await this.assertSlotsFree(
          existingId,
          foods.filter((food) => missing.includes(food.id)),
        );
        await this.prisma.$transaction(async (tx) => {
          for (const food of foods.filter((row) => missing.includes(row.id))) {
            await tx.linkedFoodMember.create({
              data: {
                linkedFoodId: existingId,
                foodId: food.id,
                source: food.source,
              },
            });
          }
        });
        await this.rebuildOneUnlocked(existingId);
        await this.record(actor, 'link', existingId);
        return { linkedFoodId: existingId, created: false };
      }
      this.assertNewMembership(foods);
      const created = await this.prisma.linkedFood.create({
        data: {
          name: foods[0]?.name ?? 'Combined food',
          description: foods[0]?.description ?? null,
          category: foods[0]?.category ?? null,
          members: {
            create: foods.map((food) => ({
              foodId: food.id,
              source: food.source,
            })),
          },
        },
      });
      await this.rebuildOneUnlocked(created.id);
      await this.record(actor, 'link', created.id);
      return { linkedFoodId: created.id, created: true };
    });
  }

  async rebuild(
    linkedFoodId: string | null,
    actor: LinkedFoodActor = SYSTEM_ACTOR,
    options: { lockAlreadyHeld?: boolean; coalesceIfBusy?: boolean } = {},
  ): Promise<LinkedFoodRebuildResult> {
    if (options.coalesceIfBusy === true && options.lockAlreadyHeld !== true) {
      const ran = await tryWithReferenceImportRunLock(() =>
        this.rebuildUnlocked(linkedFoodId, actor),
      );
      if (ran === undefined) {
        await this.markRebuildPending();
        throw new LinkedFoodBusyError();
      }
      return ran;
    }
    try {
      return await this.withLock(options.lockAlreadyHeld === true, () =>
        this.rebuildUnlocked(linkedFoodId, actor),
      );
    } catch (error: unknown) {
      if (error instanceof LinkedFoodBusyError) {
        throw error;
      }
      if (error instanceof Error && error.message.includes('already running')) {
        throw new LinkedFoodBusyError();
      }
      throw error;
    }
  }

  async rebuildAfterImport(
    source: string,
    options: { lockAlreadyHeld: boolean },
  ): Promise<LinkedFoodRebuildResult | null> {
    if (!isLinkedFoodMemberSource(source)) {
      return null;
    }
    const linkedIds = await this.prisma.linkedFoodMember.findMany({
      where: { source },
      select: { linkedFoodId: true },
      distinct: ['linkedFoodId'],
    });
    if (linkedIds.length === 0) {
      return {
        linkedFoodCount: 0,
        rebuiltCount: 0,
        unchangedCount: 0,
        unavailableCount: 0,
      };
    }
    return this.rebuild(null, SYSTEM_ACTOR, {
      lockAlreadyHeld: options.lockAlreadyHeld,
    });
  }

  async setPriority(
    priority: readonly string[],
    actor: LinkedFoodActor,
  ): Promise<LinkedFoodStatus> {
    const parsed = parsePriorityInput(priority);
    return this.withLock(false, async () => {
      await this.settings.set(LINKED_FOOD_PRIORITY_SETTING_KEY, parsed);
      await this.rebuildUnlocked(null, actor);
      await this.record(actor, 'priority', null);
      return this.status();
    });
  }

  async withdrawSource(
    source: string,
    actor: LinkedFoodActor,
  ): Promise<LinkedFoodStatus> {
    const parsed = readMemberSource(source);
    return this.withLock(false, async () => {
      const withdrawn = await this.readWithdrawn();
      if (!withdrawn.includes(parsed)) {
        withdrawn.push(parsed);
        await this.settings.set(LINKED_FOOD_WITHDRAWN_SETTING_KEY, withdrawn);
      }
      await this.rebuildUnlocked(null, actor);
      await this.record(actor, 'remove-source', null);
      return this.status();
    });
  }

  async restoreSource(
    source: string,
    actor: LinkedFoodActor,
  ): Promise<LinkedFoodStatus> {
    const parsed = readMemberSource(source);
    return this.withLock(false, async () => {
      const withdrawn = (await this.readWithdrawn()).filter(
        (entry) => entry !== parsed,
      );
      await this.settings.set(LINKED_FOOD_WITHDRAWN_SETTING_KEY, withdrawn);
      await this.rebuildUnlocked(null, actor);
      await this.record(actor, 'restore-source', null);
      return this.status();
    });
  }

  /**
   * Detach a source food, rebuild its linked food, then delete the food entity.
   * Derived nutrients and portions that food supplied are removed first.
   */
  async removeImportedFood(foodId: string): Promise<void> {
    await this.withLock(false, async () => {
      await this.prisma.$transaction(async (tx) => {
        const member = await tx.linkedFoodMember.findUnique({
          where: { foodId },
        });
        await tx.linkedFoodNutrient.deleteMany({
          where: { suppliedFoodId: foodId },
        });
        await tx.linkedFoodPortion.deleteMany({
          where: { suppliedFoodId: foodId },
        });
        if (member !== null) {
          await tx.linkedFoodMember.delete({ where: { id: member.id } });
        }
        await tx.foodNutrient.deleteMany({ where: { entityId: foodId } });
        await tx.foodPortion.deleteMany({ where: { entityId: foodId } });
        await tx.foodProfile.deleteMany({ where: { entityId: foodId } });
        await tx.sourceRecord.deleteMany({
          where: { canonicalEntityId: foodId },
        });
        await tx.referenceEntity.delete({ where: { id: foodId } });
        if (member !== null) {
          await this.rebuildOneInTransaction(tx, member.linkedFoodId);
        }
      });
    });
  }

  async readPriority(): Promise<LinkedFoodMemberSource[]> {
    const row = await this.settings.findByKey(LINKED_FOOD_PRIORITY_SETTING_KEY);
    if (row === null) {
      return [...DEFAULT_LINKED_FOOD_SOURCE_PRIORITY];
    }
    return parseLinkedFoodSourcePriority(row.value);
  }

  private async rebuildUnlocked(
    linkedFoodId: string | null,
    actor: LinkedFoodActor,
  ): Promise<LinkedFoodRebuildResult> {
    await this.writeRebuildStatus({
      state: 'running',
      startedAt: new Date().toISOString(),
      finishedAt: null,
      error: null,
      result: null,
    });
    try {
      const ids =
        linkedFoodId === null
          ? (
              await this.prisma.linkedFood.findMany({
                select: { id: true },
                orderBy: { id: 'asc' },
              })
            ).map((row) => row.id)
          : [linkedFoodId];
      if (linkedFoodId !== null) {
        const exists = await this.prisma.linkedFood.findUnique({
          where: { id: linkedFoodId },
          select: { id: true },
        });
        if (exists === null) {
          throw new LinkedFoodNotFoundError(linkedFoodId);
        }
      }
      const result: LinkedFoodRebuildResult = {
        linkedFoodCount: ids.length,
        rebuiltCount: 0,
        unchangedCount: 0,
        unavailableCount: 0,
      };
      for (
        let index = 0;
        index < ids.length;
        index += LINKED_FOOD_REBUILD_BATCH
      ) {
        const batch = ids.slice(index, index + LINKED_FOOD_REBUILD_BATCH);
        for (const id of batch) {
          const changed = await this.prisma.$transaction(async (tx) =>
            this.rebuildOneInTransaction(tx, id),
          );
          if (changed === 'unavailable') {
            result.unavailableCount += 1;
          } else if (changed === 'unchanged') {
            result.unchangedCount += 1;
          } else {
            result.rebuiltCount += 1;
          }
        }
      }
      await this.writeRebuildStatus({
        state: 'succeeded',
        startedAt: null,
        finishedAt: new Date().toISOString(),
        error: null,
        result,
      });
      await this.record(actor, 'rebuild', linkedFoodId);
      await this.runPendingRebuild(actor);
      return result;
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Linked food rebuild failed.';
      await this.writeRebuildStatus({
        state: 'failed',
        startedAt: null,
        finishedAt: new Date().toISOString(),
        error: message,
        result: null,
      });
      throw error;
    }
  }

  private async rebuildOneUnlocked(linkedFoodId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.rebuildOneInTransaction(tx, linkedFoodId);
    });
  }

  private async rebuildOneInTransaction(
    tx: Prisma.TransactionClient,
    linkedFoodId: string,
  ): Promise<'changed' | 'unchanged' | 'unavailable'> {
    const linked = await tx.linkedFood.findUnique({
      where: { id: linkedFoodId },
      include: {
        members: {
          include: {
            food: {
              include: {
                foodProfile: {
                  include: {
                    nutrients: true,
                    portions: { orderBy: { position: 'asc' } },
                  },
                },
                sourceRecords: { take: 1 },
              },
            },
          },
        },
        nutrients: true,
        portions: { orderBy: { position: 'asc' } },
      },
    });
    if (linked === null) {
      throw new LinkedFoodNotFoundError(linkedFoodId);
    }
    const [priority, withdrawn] = await Promise.all([
      this.readPriority(),
      this.readWithdrawn(),
    ]);
    const members: CombineMember[] = linked.members.map((member) => {
      const profile = member.food.foodProfile;
      const record = member.food.sourceRecords[0];
      return {
        foodId: member.food.id,
        source: member.source as CombineMember['source'],
        sourceDataset: record?.sourceDataset ?? null,
        name: member.food.canonicalName,
        description: member.food.description,
        category: profile?.foodCategory ?? null,
        nutrients: (profile?.nutrients ?? []).map((row) => ({
          nutrientId: row.nutrientId,
          amountPer100g: row.amountPer100g.toString(),
        })),
        portions: (profile?.portions ?? []).map((row) => ({
          description: row.description,
          gramWeight: row.gramWeight.toString(),
          volumeAmount:
            row.volumeAmount === null ? null : row.volumeAmount.toString(),
          volumeUnit: row.volumeUnit,
        })),
      };
    });
    const combined = combineLinkedFoodProfile(members, priority, withdrawn);
    if (combined === null) {
      const alreadyEmpty =
        linked.nutrients.length === 0 && linked.portions.length === 0;
      if (!alreadyEmpty) {
        await tx.linkedFoodNutrient.deleteMany({ where: { linkedFoodId } });
        await tx.linkedFoodPortion.deleteMany({ where: { linkedFoodId } });
      }
      return alreadyEmpty ? 'unavailable' : 'changed';
    }
    const sameHeader =
      linked.name === combined.name &&
      linked.description === combined.description &&
      linked.category === combined.category;
    const sameNutrients = nutrientsMatch(linked.nutrients, combined.nutrients);
    const samePortions = portionsMatch(linked.portions, combined.portions);
    if (sameHeader && sameNutrients && samePortions) {
      return 'unchanged';
    }
    if (!sameHeader) {
      await tx.linkedFood.update({
        where: { id: linkedFoodId },
        data: {
          name: combined.name,
          description: combined.description,
          category: combined.category,
        },
      });
    }
    if (!sameNutrients) {
      await syncNutrients(
        tx,
        linkedFoodId,
        linked.nutrients,
        combined.nutrients,
      );
    }
    if (!samePortions) {
      await syncPortions(tx, linkedFoodId, linked.portions, combined.portions);
    }
    return 'changed';
  }

  private async loadLinkableFoods(ids: readonly string[]) {
    const entities = await this.prisma.referenceEntity.findMany({
      where: {
        id: { in: [...ids] },
        deletedAt: null,
        entityKind: 'food',
        foodProfile: { isNot: null },
      },
      include: { sourceRecords: { take: 1 }, foodProfile: true },
    });
    if (entities.length !== ids.length) {
      throw new LinkedFoodError(
        'Every linked food id must be an imported catalog food.',
      );
    }
    const foods = entities.map((entity) => {
      const record = entity.sourceRecords[0];
      return {
        id: entity.id,
        name: entity.canonicalName,
        description: entity.description,
        category: entity.foodProfile?.foodCategory ?? null,
        householdId: entity.householdId,
        source: record?.sourceCode ?? '',
        sourceDataset: record?.sourceDataset ?? null,
      };
    });
    for (const food of foods) {
      if (food.householdId !== null || !isLinkedFoodMemberSource(food.source)) {
        throw new LinkedFoodError(
          'Only imported USDA, CNF, and Open Food Facts foods can be linked.',
        );
      }
    }
    return foods;
  }

  private assertNewMembership(
    foods: readonly {
      id: string;
      source: string;
      sourceDataset: string | null;
    }[],
  ): void {
    const seen = new Set<string>();
    for (const food of foods) {
      const slot = membershipSlot(food.source, food.sourceDataset);
      if (seen.has(slot)) {
        throw new LinkedFoodConflictError(
          `A combined food can include only one ${slot} food.`,
        );
      }
      seen.add(slot);
    }
  }

  private async assertSlotsFree(
    linkedFoodId: string,
    foods: readonly { source: string; sourceDataset: string | null }[],
  ): Promise<void> {
    const members = await this.prisma.linkedFoodMember.findMany({
      where: { linkedFoodId },
      include: {
        food: { include: { sourceRecords: { take: 1 } } },
      },
    });
    const seen = new Set(
      members.map((member) =>
        membershipSlot(
          member.source,
          member.food.sourceRecords[0]?.sourceDataset ?? null,
        ),
      ),
    );
    for (const food of foods) {
      const slot = membershipSlot(food.source, food.sourceDataset);
      if (seen.has(slot)) {
        throw new LinkedFoodConflictError(
          `That combined food already has a ${slot} member.`,
        );
      }
      seen.add(slot);
    }
  }

  private async withLock<T>(
    alreadyHeld: boolean,
    work: () => Promise<T>,
  ): Promise<T> {
    try {
      return await withReferenceImportRunLockHeld(alreadyHeld, work);
    } catch (error: unknown) {
      if (error instanceof Error && error.message.includes('already running')) {
        throw new LinkedFoodBusyError();
      }
      throw error;
    }
  }

  private async readWithdrawn(): Promise<LinkedFoodMemberSource[]> {
    const row = await this.settings.findByKey(
      LINKED_FOOD_WITHDRAWN_SETTING_KEY,
    );
    if (row === null) {
      return [];
    }
    return parseWithdrawnSources(row.value);
  }

  private async readRebuildStatus(): Promise<LinkedFoodRebuildStatus | null> {
    const row = await this.settings.findByKey(
      LINKED_FOOD_REBUILD_STATUS_SETTING_KEY,
    );
    if (row === null || typeof row.value !== 'object' || row.value === null) {
      return null;
    }
    return row.value as unknown as LinkedFoodRebuildStatus;
  }

  private async writeRebuildStatus(
    status: LinkedFoodRebuildStatus,
  ): Promise<void> {
    await this.settings.set(
      LINKED_FOOD_REBUILD_STATUS_SETTING_KEY,
      status as unknown as Prisma.InputJsonValue,
    );
  }

  private async markRebuildPending(): Promise<void> {
    await this.settings.set(LINKED_FOOD_REBUILD_PENDING_SETTING_KEY, true);
  }

  private async runPendingRebuild(actor: LinkedFoodActor): Promise<void> {
    const pending = await this.settings.findByKey(
      LINKED_FOOD_REBUILD_PENDING_SETTING_KEY,
    );
    if (pending?.value !== true) {
      return;
    }
    await this.settings.set(LINKED_FOOD_REBUILD_PENDING_SETTING_KEY, false);
    await this.rebuildUnlocked(null, actor);
  }

  private async record(
    actor: LinkedFoodActor,
    adminAction: string,
    resourceId: string | null,
  ): Promise<void> {
    if (this.audit === undefined) {
      return;
    }
    await this.audit.record({
      actor: actor.actor,
      action: 'ADMIN_ACTION',
      resourceType: 'linked_food',
      resourceId,
      moduleId: 'core',
      context: actor.context,
      metadata: { adminAction },
    });
  }
}

const linkedFoodInclude = {
  members: {
    include: { food: { select: { id: true } } },
  },
  nutrients: {
    include: { nutrient: true },
    orderBy: { nutrient: { code: 'asc' as const } },
  },
  portions: {
    orderBy: [{ position: 'asc' as const }, { id: 'asc' as const }],
  },
} satisfies Prisma.LinkedFoodInclude;

function membershipSlot(source: string, sourceDataset: string | null): string {
  if (source === 'USDA_FDC') {
    return `USDA_FDC:${sourceDataset ?? 'unknown'}`;
  }
  return source;
}

function parsePriorityInput(
  priority: readonly string[],
): LinkedFoodMemberSource[] {
  if (priority.length === 0) {
    throw new LinkedFoodError('Source priority needs at least one source.');
  }
  const parsed: LinkedFoodMemberSource[] = [];
  for (const entry of priority) {
    if (!isLinkedFoodMemberSource(entry)) {
      throw new LinkedFoodError(`Unknown linked-food source ${entry}.`);
    }
    if (parsed.includes(entry)) {
      throw new LinkedFoodError('Source priority cannot repeat a source.');
    }
    parsed.push(entry);
  }
  return parseLinkedFoodSourcePriority(parsed);
}

function readMemberSource(source: string): LinkedFoodMemberSource {
  if (!isLinkedFoodMemberSource(source)) {
    throw new LinkedFoodError(`Unknown linked-food source ${source}.`);
  }
  return source;
}

function nutrientsMatch(
  stored: readonly {
    nutrientId: string;
    amountPer100g: Prisma.Decimal;
    suppliedSource: string;
    suppliedFoodId: string;
  }[],
  combined: readonly {
    nutrientId: string;
    amountPer100g: string;
    suppliedSource: string;
    suppliedFoodId: string;
  }[],
): boolean {
  if (stored.length !== combined.length) {
    return false;
  }
  const byId = new Map(stored.map((row) => [row.nutrientId, row]));
  return combined.every((row) => {
    const current = byId.get(row.nutrientId);
    return (
      current !== undefined &&
      current.amountPer100g.toString() === row.amountPer100g &&
      current.suppliedSource === row.suppliedSource &&
      current.suppliedFoodId === row.suppliedFoodId
    );
  });
}

function portionsMatch(
  stored: readonly {
    position: number;
    description: string;
    gramWeight: Prisma.Decimal;
    volumeAmount: Prisma.Decimal | null;
    volumeUnit: string | null;
    suppliedSource: string;
    suppliedFoodId: string;
  }[],
  combined: readonly {
    position: number;
    description: string;
    gramWeight: string;
    volumeAmount: string | null;
    volumeUnit: string | null;
    suppliedSource: string;
    suppliedFoodId: string;
  }[],
): boolean {
  if (stored.length !== combined.length) {
    return false;
  }
  return combined.every((row, index) => {
    const current = stored[index];
    return (
      current !== undefined &&
      current.position === row.position &&
      current.description === row.description &&
      current.gramWeight.toString() === row.gramWeight &&
      (current.volumeAmount === null
        ? row.volumeAmount === null
        : current.volumeAmount.toString() === row.volumeAmount) &&
      current.volumeUnit === row.volumeUnit &&
      current.suppliedSource === row.suppliedSource &&
      current.suppliedFoodId === row.suppliedFoodId
    );
  });
}

async function syncNutrients(
  tx: Prisma.TransactionClient,
  linkedFoodId: string,
  stored: readonly { id: string; nutrientId: string }[],
  combined: readonly {
    nutrientId: string;
    amountPer100g: string;
    suppliedSource: LinkedFoodMemberSource;
    suppliedFoodId: string;
  }[],
): Promise<void> {
  const keep = new Set(combined.map((row) => row.nutrientId));
  const remove = stored.filter((row) => !keep.has(row.nutrientId));
  if (remove.length > 0) {
    await tx.linkedFoodNutrient.deleteMany({
      where: { id: { in: remove.map((row) => row.id) } },
    });
  }
  const byNutrient = new Map(stored.map((row) => [row.nutrientId, row]));
  for (const row of combined) {
    const current = byNutrient.get(row.nutrientId);
    if (current === undefined) {
      await tx.linkedFoodNutrient.create({
        data: {
          linkedFoodId,
          nutrientId: row.nutrientId,
          amountPer100g: row.amountPer100g,
          suppliedSource: row.suppliedSource,
          suppliedFoodId: row.suppliedFoodId,
        },
      });
      continue;
    }
    await tx.linkedFoodNutrient.update({
      where: { id: current.id },
      data: {
        amountPer100g: row.amountPer100g,
        suppliedSource: row.suppliedSource,
        suppliedFoodId: row.suppliedFoodId,
      },
    });
  }
}

async function syncPortions(
  tx: Prisma.TransactionClient,
  linkedFoodId: string,
  stored: readonly {
    id: string;
    suppliedFoodId: string;
    description: string;
  }[],
  combined: readonly {
    position: number;
    description: string;
    gramWeight: string;
    volumeAmount: string | null;
    volumeUnit: string | null;
    suppliedSource: LinkedFoodMemberSource;
    suppliedFoodId: string;
  }[],
): Promise<void> {
  const used = new Set<string>();
  const matched: { id: string; row: (typeof combined)[number] }[] = [];
  for (const row of combined) {
    const current = stored.find(
      (entry) =>
        !used.has(entry.id) &&
        entry.suppliedFoodId === row.suppliedFoodId &&
        entry.description === row.description,
    );
    if (current !== undefined) {
      used.add(current.id);
      matched.push({ id: current.id, row });
    }
  }
  const remove = stored.filter((entry) => !used.has(entry.id));
  if (remove.length > 0) {
    await tx.linkedFoodPortion.deleteMany({
      where: { id: { in: remove.map((entry) => entry.id) } },
    });
  }
  for (const [index, entry] of matched.entries()) {
    await tx.linkedFoodPortion.update({
      where: { id: entry.id },
      data: { position: -(index + 1) },
    });
  }
  for (const entry of matched) {
    await tx.linkedFoodPortion.update({
      where: { id: entry.id },
      data: {
        position: entry.row.position,
        gramWeight: entry.row.gramWeight,
        volumeAmount: entry.row.volumeAmount,
        volumeUnit: entry.row.volumeUnit,
        suppliedSource: entry.row.suppliedSource,
      },
    });
  }
  for (const row of combined) {
    const already = matched.some(
      (entry) =>
        entry.row.suppliedFoodId === row.suppliedFoodId &&
        entry.row.description === row.description &&
        entry.row.position === row.position,
    );
    if (already) {
      continue;
    }
    await tx.linkedFoodPortion.create({
      data: {
        linkedFoodId,
        position: row.position,
        description: row.description,
        gramWeight: row.gramWeight,
        volumeAmount: row.volumeAmount,
        volumeUnit: row.volumeUnit,
        suppliedSource: row.suppliedSource,
        suppliedFoodId: row.suppliedFoodId,
      },
    });
  }
}
