import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { FoodSource } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  isUniqueConstraintError,
  uniqueConstraintFields,
} from '../repository/prisma-error.js';
import { whereNotDeleted } from '../repository/where-active.js';
import type {
  CreateFoodDraft,
  FoodNutrientDraft,
  FoodPortionDraft,
  UpdateFoodDraft,
} from './food-body.js';
import { assertCustomFood } from './food-source.js';

export const foodInclude = {
  nutrients: {
    include: { nutrient: true },
    orderBy: { nutrient: { code: 'asc' as const } },
  },
  portions: {
    orderBy: [{ position: 'asc' as const }, { id: 'asc' as const }],
  },
} satisfies Prisma.FoodInclude;

export type FoodWithDetails = Prisma.FoodGetPayload<{
  include: typeof foodInclude;
}>;

export class FoodNotFoundError extends Error {
  readonly id: string;

  constructor(id: string) {
    super('Food was not found.');
    this.name = 'FoodNotFoundError';
    this.id = id;
  }
}

export class UnknownNutrientError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(`Nutrient ${code} is not defined. Include name and unit to add it.`);
    this.name = 'UnknownNutrientError';
    this.code = code;
  }
}

export class NutrientDefinitionConflictError extends Error {
  readonly code: string;

  constructor(code: string, name: string, unit: string) {
    super(`Nutrient ${code} is already defined as ${name} (${unit}).`);
    this.name = 'NutrientDefinitionConflictError';
    this.code = code;
  }
}

export class FoodSourceIdConflictError extends Error {
  readonly sourceId: string;

  constructor(sourceId: string) {
    super(`A USER food with sourceId ${sourceId} already exists.`);
    this.name = 'FoodSourceIdConflictError';
    this.sourceId = sourceId;
  }
}

export interface NewCustomFood extends CreateFoodDraft {
  householdId: string;
  createdById: string;
  sourceId: string;
}

/**
 * Foods visible to one household: its own custom foods, plus instance-wide
 * imports that have not been soft-deleted. Another household's USER rows
 * are not in this filter.
 */
export function visibleFoodWhere(
  id: string,
  householdId: string,
): Prisma.FoodWhereInput {
  return whereNotDeleted({
    id,
    OR: [
      { source: 'USER', householdId },
      {
        source: { in: ['USDA_FDC', 'VITA'] satisfies FoodSource[] },
        householdId: null,
      },
    ],
  });
}

@Injectable()
export class FoodRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: NewCustomFood): Promise<FoodWithDetails> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const nutrientIds = await resolveNutrients(tx, input.nutrients);
        return tx.food.create({
          data: {
            householdId: input.householdId,
            createdById: input.createdById,
            name: input.name,
            description: input.description,
            source: 'USER',
            sourceId: input.sourceId,
            category: input.category,
            brand: input.brand,
            nutrients: {
              create: input.nutrients.map((nutrient, index) => ({
                nutrientId: idAt(nutrientIds, index, nutrient.code),
                amountPer100g: nutrient.amountPer100g,
              })),
            },
            portions: {
              create: input.portions.map((portion, position) =>
                portionData(portion, position),
              ),
            },
          },
          include: foodInclude,
        });
      });
    } catch (error: unknown) {
      throw mapSourceIdConflict(error, input.sourceId);
    }
  }

  findVisible(
    id: string,
    householdId: string,
  ): Promise<FoodWithDetails | null> {
    return this.prisma.food.findFirst({
      where: visibleFoodWhere(id, householdId),
      include: foodInclude,
    });
  }

  async update(
    id: string,
    householdId: string,
    input: UpdateFoodDraft,
  ): Promise<FoodWithDetails> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.food.findFirst({
        where: visibleFoodWhere(id, householdId),
      });
      if (existing === null) {
        throw new FoodNotFoundError(id);
      }
      assertCustomFood(existing.source, 'update');
      const nutrientIds =
        input.nutrients === undefined
          ? []
          : await resolveNutrients(tx, input.nutrients);
      return tx.food.update({
        where: { id: existing.id },
        data: {
          ...scalarUpdate(input),
          ...(input.nutrients === undefined
            ? {}
            : {
                nutrients: {
                  deleteMany: {},
                  create: input.nutrients.map((nutrient, index) => ({
                    nutrientId: idAt(nutrientIds, index, nutrient.code),
                    amountPer100g: nutrient.amountPer100g,
                  })),
                },
              }),
          ...(input.portions === undefined
            ? {}
            : {
                portions: {
                  deleteMany: {},
                  create: input.portions.map((portion, position) =>
                    portionData(portion, position),
                  ),
                },
              }),
        },
        include: foodInclude,
      });
    });
  }

  async softDelete(id: string, householdId: string): Promise<FoodWithDetails> {
    const existing = await this.findVisible(id, householdId);
    if (existing === null) {
      throw new FoodNotFoundError(id);
    }
    assertCustomFood(existing.source, 'delete');
    await this.prisma.food.update({
      where: { id: existing.id },
      data: { deletedAt: new Date() },
    });
    return existing;
  }
}

function portionData(
  portion: FoodPortionDraft,
  position: number,
): Prisma.FoodPortionCreateWithoutFoodInput {
  return {
    position,
    description: portion.description,
    gramWeight: portion.gramWeight,
    volumeAmount: portion.volumeAmount,
    volumeUnit: portion.volumeUnit,
  };
}

function scalarUpdate(input: UpdateFoodDraft): Prisma.FoodUpdateInput {
  const data: Prisma.FoodUpdateInput = {};
  if (input.name !== undefined) {
    data.name = input.name;
  }
  if (input.description !== undefined) {
    data.description = input.description;
  }
  if (input.category !== undefined) {
    data.category = input.category;
  }
  if (input.brand !== undefined) {
    data.brand = input.brand;
  }
  return data;
}

async function resolveNutrients(
  tx: Prisma.TransactionClient,
  nutrients: readonly FoodNutrientDraft[],
): Promise<string[]> {
  const ids: string[] = [];
  for (const nutrient of nutrients) {
    ids.push(await resolveNutrient(tx, nutrient));
  }
  return ids;
}

async function resolveNutrient(
  tx: Prisma.TransactionClient,
  draft: FoodNutrientDraft,
): Promise<string> {
  const existing = await tx.nutrient.findUnique({
    where: { code: draft.code },
  });
  if (existing !== null) {
    assertSameDefinition(draft, existing.name, existing.unit);
    return existing.id;
  }
  if (draft.name === null || draft.unit === null) {
    throw new UnknownNutrientError(draft.code);
  }
  try {
    const created = await tx.nutrient.create({
      data: { code: draft.code, name: draft.name, unit: draft.unit },
    });
    return created.id;
  } catch (error: unknown) {
    if (!isUniqueConstraintError(error)) {
      throw error;
    }
    const raced = await tx.nutrient.findUnique({
      where: { code: draft.code },
    });
    if (raced === null) {
      throw error;
    }
    assertSameDefinition(draft, raced.name, raced.unit);
    return raced.id;
  }
}

function assertSameDefinition(
  draft: FoodNutrientDraft,
  name: string,
  unit: string,
): void {
  const nameMismatch = draft.name !== null && draft.name !== name;
  const unitMismatch = draft.unit !== null && draft.unit !== unit;
  if (nameMismatch || unitMismatch) {
    throw new NutrientDefinitionConflictError(draft.code, name, unit);
  }
}

function idAt(ids: readonly string[], index: number, code: string): string {
  const id = ids[index];
  if (id === undefined) {
    throw new Error(`Nutrient ${code} was not saved.`);
  }
  return id;
}

function mapSourceIdConflict(error: unknown, sourceId: string): unknown {
  if (!isUniqueConstraintError(error)) {
    return error;
  }
  const fields = uniqueConstraintFields(error);
  const matchesSource = fields.some(
    (field) => field.includes('sourceId') || field.includes('source'),
  );
  if (!matchesSource && fields.length > 0) {
    return error;
  }
  return new FoodSourceIdConflictError(sourceId);
}
