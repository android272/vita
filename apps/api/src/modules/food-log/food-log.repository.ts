import { Injectable } from '@nestjs/common';
import {
  readNutrientDisplayMetadata,
  type FoodLogNutritionSnapshot,
  type FoodLogNutrientTotal,
} from '@vita/types';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { whereNotDeleted } from '../../repository/where-active.js';
import type {
  FoodLogEntryDraft,
  FoodLogEntryRecord,
  FoodLogEntryUpdate,
  FoodLogListFilter,
} from './food-log.js';

type EntryRow = Prisma.FoodLogEntryGetPayload<Record<string, never>>;

@Injectable()
export class FoodLogRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    householdId: string,
    filter: FoodLogListFilter,
  ): Promise<FoodLogEntryRecord[]> {
    const eatenAt: Prisma.DateTimeFilter = {};
    if (filter.start !== undefined) {
      eatenAt.gte = filter.start;
    }
    if (filter.end !== undefined) {
      eatenAt.lte = filter.end;
    }
    const rows = await this.prisma.foodLogEntry.findMany({
      where: whereNotDeleted({
        householdId,
        ...(filter.userId === undefined ? {} : { userId: filter.userId }),
        ...(filter.start === undefined && filter.end === undefined
          ? {}
          : { eatenAt }),
      }),
      orderBy: [{ eatenAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toEntry);
  }

  async find(
    householdId: string,
    id: string,
  ): Promise<FoodLogEntryRecord | null> {
    const row = await this.prisma.foodLogEntry.findFirst({
      where: whereNotDeleted({ id, householdId }),
    });
    return row === null ? null : toEntry(row);
  }

  async create(
    householdId: string,
    draft: FoodLogEntryDraft,
    snapshot: FoodLogNutritionSnapshot,
  ): Promise<FoodLogEntryRecord> {
    const row = await this.prisma.foodLogEntry.create({
      data: {
        householdId,
        userId: draft.userId,
        ownershipScope: 'PERSONAL',
        eatenAt: draft.eatenAt,
        recipeId: draft.recipeId,
        foodId: draft.foodId,
        title: draft.title,
        servings: draft.servings,
        quantity: draft.quantity,
        unit: draft.unit,
        note: draft.note,
        nutritionSnapshot: snapshot as unknown as Prisma.InputJsonValue,
        createdById: draft.createdById,
        updatedById: draft.createdById,
      },
    });
    return toEntry(row);
  }

  async update(
    householdId: string,
    id: string,
    update: FoodLogEntryUpdate,
    snapshot: FoodLogNutritionSnapshot,
    title: string | null,
    updatedById: string,
  ): Promise<FoodLogEntryRecord | null> {
    const existing = await this.prisma.foodLogEntry.findFirst({
      where: whereNotDeleted({ id, householdId }),
    });
    if (existing === null) {
      return null;
    }
    const row = await this.prisma.foodLogEntry.update({
      where: { id: existing.id },
      data: {
        ...entryUpdate(update),
        title,
        nutritionSnapshot: snapshot as unknown as Prisma.InputJsonValue,
        updatedById,
      },
    });
    return toEntry(row);
  }

  async setSensitivity(
    householdId: string,
    id: string,
    sensitivity: FoodLogEntryRecord['sensitivity'],
    updatedById: string,
  ): Promise<FoodLogEntryRecord | null> {
    const existing = await this.prisma.foodLogEntry.findFirst({
      where: whereNotDeleted({ id, householdId }),
    });
    if (existing === null) {
      return null;
    }
    const row = await this.prisma.foodLogEntry.update({
      where: { id: existing.id },
      data: { sensitivity, updatedById },
    });
    return toEntry(row);
  }

  async setPhoto(
    householdId: string,
    id: string,
    photoAssetId: string | null,
    updatedById: string,
  ): Promise<FoodLogEntryRecord | null> {
    const existing = await this.prisma.foodLogEntry.findFirst({
      where: whereNotDeleted({ id, householdId }),
    });
    if (existing === null) {
      return null;
    }
    const row = await this.prisma.foodLogEntry.update({
      where: { id: existing.id },
      data: { photoAssetId, updatedById },
    });
    return toEntry(row);
  }

  async remove(
    householdId: string,
    id: string,
    updatedById: string,
  ): Promise<boolean> {
    const existing = await this.prisma.foodLogEntry.findFirst({
      where: whereNotDeleted({ id, householdId }),
    });
    if (existing === null) {
      return false;
    }
    await this.prisma.foodLogEntry.update({
      where: { id: existing.id },
      data: { deletedAt: new Date(), updatedById },
    });
    return true;
  }
}

function entryUpdate(
  update: FoodLogEntryUpdate,
): Prisma.FoodLogEntryUncheckedUpdateInput {
  const data: Prisma.FoodLogEntryUncheckedUpdateInput = {};
  if (update.userId !== undefined) {
    data.userId = update.userId;
  }
  if (update.eatenAt !== undefined) {
    data.eatenAt = update.eatenAt;
  }
  if (update.recipeId !== undefined) {
    data.recipeId = update.recipeId;
  }
  if (update.foodId !== undefined) {
    data.foodId = update.foodId;
  }
  if (update.servings !== undefined) {
    data.servings = update.servings;
  }
  if (update.quantity !== undefined) {
    data.quantity = update.quantity;
  }
  if (update.unit !== undefined) {
    data.unit = update.unit;
  }
  if (update.note !== undefined) {
    data.note = update.note;
  }
  return data;
}

function toEntry(row: EntryRow): FoodLogEntryRecord {
  return {
    id: row.id,
    householdId: row.householdId,
    userId: row.userId,
    ownershipScope: row.ownershipScope,
    sensitivity: row.sensitivity,
    eatenAt: row.eatenAt,
    recipeId: row.recipeId,
    foodId: row.foodId,
    title: row.title,
    servings: optionalQuantity(row.servings),
    quantity: optionalQuantity(row.quantity),
    unit: row.unit,
    photoAssetId: row.photoAssetId,
    note: row.note,
    nutritionSnapshot: readSnapshot(row.nutritionSnapshot),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function optionalQuantity(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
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
  throw new Error('Food log quantity could not be read.');
}

function readSnapshot(value: Prisma.JsonValue): FoodLogNutritionSnapshot {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Food log nutrition snapshot could not be read.');
  }
  const record = value as Record<string, unknown>;
  const status = record.status;
  const source = record.source;
  if (
    (status !== 'complete' && status !== 'partial' && status !== 'missing') ||
    (source !== 'recipe' && source !== 'food' && source !== 'free-text') ||
    !Array.isArray(record.nutrients) ||
    !Array.isArray(record.issues)
  ) {
    throw new Error('Food log nutrition snapshot could not be read.');
  }
  return {
    status,
    source,
    nutrients: record.nutrients.map(readNutrientTotal),
    issues: record.issues as FoodLogNutritionSnapshot['issues'],
  };
}

function readNutrientTotal(value: unknown): FoodLogNutrientTotal {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Food log nutrition snapshot could not be read.');
  }
  const nutrient = value as Record<string, unknown>;
  if (
    typeof nutrient.code !== 'string' ||
    typeof nutrient.name !== 'string' ||
    typeof nutrient.unit !== 'string' ||
    typeof nutrient.amount !== 'number' ||
    (nutrient.status !== 'complete' && nutrient.status !== 'partial')
  ) {
    throw new Error('Food log nutrition snapshot could not be read.');
  }
  return {
    code: nutrient.code,
    name: nutrient.name,
    unit: nutrient.unit,
    amount: nutrient.amount,
    status: nutrient.status,
    ...readNutrientDisplayMetadata(nutrient),
  };
}
