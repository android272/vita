import { Injectable } from '@nestjs/common';
import { parseIngredientAmount } from '@vita/core';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { whereNotDeleted } from '../../repository/where-active.js';
import type {
  RecipeDraft,
  RecipeExtraTimeDraft,
  RecipeHeadingDraft,
  RecipeIngredientDraft,
  RecipeRecord,
  RecipeScope,
  RecipeSearch,
  RecipeStepDraft,
  RecipeUnitSystem,
  RecipeUpdate,
} from './recipe.js';
import { recipeSearchSql } from './recipe-search.js';

const recipeInclude = {
  ingredients: {
    where: { deletedAt: null },
    orderBy: [{ position: 'asc' as const }, { id: 'asc' as const }],
  },
  steps: {
    where: { deletedAt: null },
    orderBy: [{ position: 'asc' as const }, { id: 'asc' as const }],
  },
  ingredientHeadings: {
    where: { deletedAt: null },
    orderBy: [
      { beforeIndex: 'asc' as const },
      { position: 'asc' as const },
      { id: 'asc' as const },
    ],
  },
  stepHeadings: {
    where: { deletedAt: null },
    orderBy: [
      { beforeIndex: 'asc' as const },
      { position: 'asc' as const },
      { id: 'asc' as const },
    ],
  },
  extraTimes: {
    where: { deletedAt: null },
    orderBy: [{ position: 'asc' as const }, { id: 'asc' as const }],
  },
} satisfies Prisma.RecipeInclude;

type RecipeRow = Prisma.RecipeGetPayload<{ include: typeof recipeInclude }>;

@Injectable()
export class RecipeRepository {
  constructor(private readonly prisma: PrismaService) {}

  async search(
    scope: RecipeScope,
    filter: RecipeSearch,
  ): Promise<RecipeRecord[]> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>(
      recipeSearchSql({
        householdId: scope.householdId,
        moduleId: scope.moduleId,
        query: filter.query,
        tag: filter.tag,
        maxTotalMinutes: filter.maxTotalMinutes,
      }),
    );
    return this.loadInOrder(rows.map((row) => readId(row.id)));
  }

  async findActiveSubRecipeParents(
    scope: RecipeScope,
    subRecipeId: string,
  ): Promise<string[]> {
    const rows = await this.prisma.recipeIngredient.findMany({
      where: {
        subRecipeId,
        deletedAt: null,
        recipe: whereNotDeleted({
          householdId: scope.householdId,
          moduleId: scope.moduleId,
        }),
      },
      select: { recipeId: true },
    });
    return [...new Set(rows.map((row) => row.recipeId))];
  }

  async listSubRecipeIds(
    scope: RecipeScope,
    recipeId: string,
  ): Promise<string[]> {
    const recipe = await this.find(scope, recipeId);
    if (recipe === null) {
      return [];
    }
    return recipe.ingredients
      .map((ingredient) => ingredient.subRecipeId)
      .filter((id): id is string => id !== null);
  }

  async find(scope: RecipeScope, id: string): Promise<RecipeRecord | null> {
    const row = await this.prisma.recipe.findFirst({
      where: whereNotDeleted({
        id,
        householdId: scope.householdId,
        moduleId: scope.moduleId,
      }),
      include: recipeInclude,
    });
    return row === null ? null : toRecord(row);
  }

  async create(
    scope: RecipeScope,
    draft: RecipeDraft,
    createdById: string,
  ): Promise<RecipeRecord> {
    const row = await this.prisma.recipe.create({
      data: {
        householdId: scope.householdId,
        moduleId: scope.moduleId,
        title: draft.title,
        description: draft.description,
        prepMinutes: draft.prepMinutes,
        cookMinutes: draft.cookMinutes,
        servings: draft.servings,
        sourceUrl: draft.sourceUrl,
        unitSystem: draft.unitSystem,
        tags: [...draft.tags],
        createdById,
        updatedById: createdById,
        ownershipScope: 'HOUSEHOLD',
        visibility: 'HOUSEHOLD',
        privacyControllerUserId: createdById,
        ingredients: {
          create: draft.ingredients.map((ingredient, position) =>
            ingredientData(ingredient, position),
          ),
        },
        steps: {
          create: draft.steps.map((step, position) => stepData(step, position)),
        },
        ingredientHeadings: {
          create: (draft.ingredientHeadings ?? []).map((heading, position) =>
            headingData(heading, position),
          ),
        },
        stepHeadings: {
          create: (draft.stepHeadings ?? []).map((heading, position) =>
            headingData(heading, position),
          ),
        },
        extraTimes: {
          create: (draft.extraTimes ?? []).map((extraTime, position) =>
            extraTimeData(extraTime, position),
          ),
        },
      },
      include: recipeInclude,
    });
    return toRecord(row);
  }

  async update(
    scope: RecipeScope,
    id: string,
    update: RecipeUpdate,
    updatedById: string,
  ): Promise<RecipeRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.recipe.findFirst({
        where: whereNotDeleted({
          id,
          householdId: scope.householdId,
          moduleId: scope.moduleId,
        }),
      });
      if (existing === null) {
        return null;
      }
      const now = new Date();
      if (update.ingredients !== undefined) {
        await replaceIngredients(tx, existing.id, update.ingredients, now);
      }
      if (update.steps !== undefined) {
        await replaceSteps(tx, existing.id, update.steps, now);
      }
      if (update.ingredientHeadings !== undefined) {
        await replaceIngredientHeadings(
          tx,
          existing.id,
          update.ingredientHeadings,
          now,
        );
      }
      if (update.stepHeadings !== undefined) {
        await replaceStepHeadings(tx, existing.id, update.stepHeadings, now);
      }
      if (update.extraTimes !== undefined) {
        await replaceExtraTimes(tx, existing.id, update.extraTimes, now);
      }
      await tx.recipe.update({
        where: { id: existing.id },
        data: { ...scalarUpdate(update), updatedAt: now, updatedById },
      });
      const loaded = await tx.recipe.findFirst({
        where: { id: existing.id },
        include: recipeInclude,
      });
      if (loaded === null) {
        throw new Error(`Recipe ${existing.id} disappeared during update.`);
      }
      return toRecord(loaded);
    });
  }

  async setPhoto(
    scope: RecipeScope,
    id: string,
    photoFileAssetId: string | null,
    updatedById: string,
  ): Promise<RecipeRecord | null> {
    const existing = await this.prisma.recipe.findFirst({
      where: whereNotDeleted({
        id,
        householdId: scope.householdId,
        moduleId: scope.moduleId,
      }),
    });
    if (existing === null) {
      return null;
    }
    const row = await this.prisma.recipe.update({
      where: { id: existing.id },
      data: { photoFileAssetId, updatedById },
      include: recipeInclude,
    });
    return toRecord(row);
  }

  async setVisibility(
    scope: RecipeScope,
    id: string,
    visibility: RecipeRecord['visibility'],
    updatedById: string,
  ): Promise<RecipeRecord | null> {
    const existing = await this.prisma.recipe.findFirst({
      where: whereNotDeleted({
        id,
        householdId: scope.householdId,
        moduleId: scope.moduleId,
      }),
    });
    if (existing === null) {
      return null;
    }
    const row = await this.prisma.recipe.update({
      where: { id: existing.id },
      data: { visibility, updatedById },
      include: recipeInclude,
    });
    return toRecord(row);
  }

  /**
   * Store when the recipe was cooked. This write leaves content, `updatedAt`,
   * and `updatedById` unchanged.
   */
  async setLastCookedAt(
    scope: RecipeScope,
    id: string,
    lastCookedAt: Date,
  ): Promise<RecipeRecord | null> {
    const existing = await this.prisma.recipe.findFirst({
      where: whereNotDeleted({
        id,
        householdId: scope.householdId,
        moduleId: scope.moduleId,
      }),
    });
    if (existing === null) {
      return null;
    }
    const row = await this.prisma.recipe.update({
      where: { id: existing.id },
      data: { lastCookedAt, updatedAt: existing.updatedAt },
      include: recipeInclude,
    });
    return toRecord(row);
  }

  async setSensitivity(
    scope: RecipeScope,
    id: string,
    sensitivity: RecipeRecord['sensitivity'],
    updatedById: string,
  ): Promise<RecipeRecord | null> {
    const existing = await this.prisma.recipe.findFirst({
      where: whereNotDeleted({
        id,
        householdId: scope.householdId,
        moduleId: scope.moduleId,
      }),
    });
    if (existing === null) {
      return null;
    }
    const row = await this.prisma.recipe.update({
      where: { id: existing.id },
      data: { sensitivity, updatedById },
      include: recipeInclude,
    });
    return toRecord(row);
  }

  async remove(
    scope: RecipeScope,
    id: string,
    updatedById: string,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.recipe.findFirst({
        where: whereNotDeleted({
          id,
          householdId: scope.householdId,
          moduleId: scope.moduleId,
        }),
      });
      if (existing === null) {
        return false;
      }
      const now = new Date();
      await tx.recipe.update({
        where: { id: existing.id },
        data: { deletedAt: now, updatedById },
      });
      await tx.recipeIngredient.updateMany({
        where: { recipeId: existing.id, deletedAt: null },
        data: { deletedAt: now },
      });
      await tx.recipeStep.updateMany({
        where: { recipeId: existing.id, deletedAt: null },
        data: { deletedAt: now },
      });
      await tx.recipeIngredientHeading.updateMany({
        where: { recipeId: existing.id, deletedAt: null },
        data: { deletedAt: now },
      });
      await tx.recipeStepHeading.updateMany({
        where: { recipeId: existing.id, deletedAt: null },
        data: { deletedAt: now },
      });
      await tx.recipeExtraTime.updateMany({
        where: { recipeId: existing.id, deletedAt: null },
        data: { deletedAt: now },
      });
      return true;
    });
  }

  private async loadInOrder(ids: readonly string[]): Promise<RecipeRecord[]> {
    if (ids.length === 0) {
      return [];
    }
    const rows = await this.prisma.recipe.findMany({
      where: { id: { in: [...ids] } },
      include: recipeInclude,
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return ids.map((id) => {
      const row = byId.get(id);
      if (row === undefined) {
        throw new Error(`Recipe ${id} was not loaded.`);
      }
      return toRecord(row);
    });
  }
}

async function replaceIngredients(
  tx: Prisma.TransactionClient,
  recipeId: string,
  ingredients: readonly RecipeIngredientDraft[],
  deletedAt: Date,
): Promise<void> {
  await tx.recipeIngredient.updateMany({
    where: { recipeId, deletedAt: null },
    data: { deletedAt },
  });
  if (ingredients.length === 0) {
    return;
  }
  await tx.recipeIngredient.createMany({
    data: ingredients.map((ingredient, position) => ({
      recipeId,
      ...ingredientData(ingredient, position),
    })),
  });
}

async function replaceSteps(
  tx: Prisma.TransactionClient,
  recipeId: string,
  steps: readonly RecipeStepDraft[],
  deletedAt: Date,
): Promise<void> {
  await tx.recipeStep.updateMany({
    where: { recipeId, deletedAt: null },
    data: { deletedAt },
  });
  if (steps.length === 0) {
    return;
  }
  await tx.recipeStep.createMany({
    data: steps.map((step, position) => ({
      recipeId,
      ...stepData(step, position),
    })),
  });
}

function ingredientData(
  ingredient: RecipeIngredientDraft,
  position: number,
): Prisma.RecipeIngredientUncheckedCreateWithoutRecipeInput {
  return {
    position,
    quantity: ingredient.quantity,
    quantityDisplay: ingredient.quantityDisplay ?? ingredient.quantity,
    quantityFormat:
      ingredient.quantityFormat === 'fraction' ? 'FRACTION' : 'DECIMAL',
    quantityNumerator: BigInt(ingredient.quantityNumerator ?? '0'),
    quantityDenominator: BigInt(ingredient.quantityDenominator ?? '1'),
    unit: ingredient.unit,
    foodId: ingredient.foodId,
    subRecipeId: ingredient.subRecipeId ?? null,
    name: ingredient.name,
    note: ingredient.note,
  };
}

function stepData(
  step: RecipeStepDraft,
  position: number,
): Prisma.RecipeStepCreateWithoutRecipeInput {
  return { position, text: step.text };
}

function headingData(
  heading: RecipeHeadingDraft,
  position: number,
): {
  position: number;
  beforeIndex: number;
  name: string;
} {
  return {
    position,
    beforeIndex: heading.beforeIndex,
    name: heading.name,
  };
}

function extraTimeData(
  extraTime: RecipeExtraTimeDraft,
  position: number,
): {
  position: number;
  name: string;
  minutes: number;
} {
  return {
    position,
    name: extraTime.name,
    minutes: extraTime.minutes,
  };
}

async function replaceIngredientHeadings(
  tx: Prisma.TransactionClient,
  recipeId: string,
  headings: readonly RecipeHeadingDraft[],
  deletedAt: Date,
): Promise<void> {
  await tx.recipeIngredientHeading.updateMany({
    where: { recipeId, deletedAt: null },
    data: { deletedAt },
  });
  if (headings.length === 0) {
    return;
  }
  await tx.recipeIngredientHeading.createMany({
    data: headings.map((heading, position) => ({
      recipeId,
      ...headingData(heading, position),
    })),
  });
}

async function replaceStepHeadings(
  tx: Prisma.TransactionClient,
  recipeId: string,
  headings: readonly RecipeHeadingDraft[],
  deletedAt: Date,
): Promise<void> {
  await tx.recipeStepHeading.updateMany({
    where: { recipeId, deletedAt: null },
    data: { deletedAt },
  });
  if (headings.length === 0) {
    return;
  }
  await tx.recipeStepHeading.createMany({
    data: headings.map((heading, position) => ({
      recipeId,
      ...headingData(heading, position),
    })),
  });
}

async function replaceExtraTimes(
  tx: Prisma.TransactionClient,
  recipeId: string,
  extraTimes: readonly RecipeExtraTimeDraft[],
  deletedAt: Date,
): Promise<void> {
  await tx.recipeExtraTime.updateMany({
    where: { recipeId, deletedAt: null },
    data: { deletedAt },
  });
  if (extraTimes.length === 0) {
    return;
  }
  await tx.recipeExtraTime.createMany({
    data: extraTimes.map((extraTime, position) => ({
      recipeId,
      ...extraTimeData(extraTime, position),
    })),
  });
}

function scalarUpdate(update: RecipeUpdate): Prisma.RecipeUpdateInput {
  const data: Prisma.RecipeUpdateInput = {};
  if (update.title !== undefined) {
    data.title = update.title;
  }
  if (update.description !== undefined) {
    data.description = update.description;
  }
  if (update.prepMinutes !== undefined) {
    data.prepMinutes = update.prepMinutes;
  }
  if (update.cookMinutes !== undefined) {
    data.cookMinutes = update.cookMinutes;
  }
  if (update.servings !== undefined) {
    data.servings = update.servings;
  }
  if (update.sourceUrl !== undefined) {
    data.sourceUrl = update.sourceUrl;
  }
  if (update.unitSystem !== undefined) {
    data.unitSystem = update.unitSystem;
  }
  if (update.tags !== undefined) {
    data.tags = [...update.tags];
  }
  return data;
}

function toRecord(row: RecipeRow): RecipeRecord {
  return {
    id: row.id,
    householdId: row.householdId,
    moduleId: row.moduleId,
    title: row.title,
    description: row.description,
    prepMinutes: row.prepMinutes,
    cookMinutes: row.cookMinutes,
    extraTimes: row.extraTimes.map((extraTime) => ({
      id: extraTime.id,
      position: extraTime.position,
      name: extraTime.name,
      minutes: extraTime.minutes,
    })),
    servings: row.servings.toString(),
    sourceUrl: row.sourceUrl,
    unitSystem: unitSystemOf(row.unitSystem),
    tags: row.tags,
    ingredients: row.ingredients.map((ingredient) => ({
      id: ingredient.id,
      position: ingredient.position,
      ...ingredientAmountRecord(ingredient),
      unit: ingredient.unit,
      foodId: ingredient.foodId,
      subRecipeId: ingredient.subRecipeId,
      subRecipe: null,
      name: ingredient.name,
      note: ingredient.note,
    })),
    steps: row.steps.map((step) => ({
      id: step.id,
      position: step.position,
      text: step.text,
    })),
    ingredientHeadings: row.ingredientHeadings.map((heading) => ({
      id: heading.id,
      position: heading.position,
      beforeIndex: heading.beforeIndex,
      name: heading.name,
    })),
    stepHeadings: row.stepHeadings.map((heading) => ({
      id: heading.id,
      position: heading.position,
      beforeIndex: heading.beforeIndex,
      name: heading.name,
    })),
    createdById: row.createdById,
    ownershipScope: row.ownershipScope,
    visibility: row.visibility,
    privacyControllerUserId: row.privacyControllerUserId,
    sensitivity: row.sensitivity,
    photoFileAssetId: row.photoFileAssetId,
    lastCookedAt: row.lastCookedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function ingredientAmountRecord(ingredient: {
  quantity: { toString(): string };
  quantityDisplay: string;
  quantityFormat: 'FRACTION' | 'DECIMAL';
  quantityNumerator: bigint;
  quantityDenominator: bigint;
}): {
  quantity: string;
  quantityDisplay: string;
  quantityFormat: 'fraction' | 'decimal';
  quantityNumerator: string;
  quantityDenominator: string;
} {
  const quantity = ingredient.quantity.toString();
  if (
    ingredient.quantityDisplay.trim() === '' ||
    ingredient.quantityNumerator <= 0n ||
    ingredient.quantityDenominator <= 0n
  ) {
    const parsed = parseIngredientAmount(quantity);
    return {
      quantity,
      quantityDisplay: parsed.display,
      quantityFormat: parsed.format,
      quantityNumerator: parsed.numerator,
      quantityDenominator: parsed.denominator,
    };
  }
  return {
    quantity,
    quantityDisplay: ingredient.quantityDisplay,
    quantityFormat:
      ingredient.quantityFormat === 'FRACTION' ? 'fraction' : 'decimal',
    quantityNumerator: ingredient.quantityNumerator.toString(),
    quantityDenominator: ingredient.quantityDenominator.toString(),
  };
}

function unitSystemOf(value: RecipeUnitSystem | null): RecipeUnitSystem | null {
  if (value === null) {
    return null;
  }
  if (value === 'IMPERIAL' || value === 'METRIC') {
    return value;
  }
  throw new Error(`Recipe unit system "${String(value)}" is not supported.`);
}

function readId(id: string): string {
  if (typeof id !== 'string' || id === '') {
    throw new Error('Recipe search returned an id that is not a string.');
  }
  return id;
}
