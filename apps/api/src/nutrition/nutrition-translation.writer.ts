import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { canonicalNutrientByCode } from './canonical-nutrients.js';
import type {
  CatalogImportFoodSource,
  CatalogTranslationPlan,
  PlannedNutrient,
} from './catalog-plan.js';
import { isCatalogImportFoodSource } from './catalog-plan.js';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';
import {
  catalogFoodGroups,
  writeCatalogFoodGroup,
  writeCatalogNutrientDefinitions,
} from './nutrition-write.js';
import type {
  DomainBatchWriteResult,
  DomainImportContext,
  DomainImportSummary,
  DomainTranslationWriter,
  DomainWriterState,
} from '../reference-data/pipeline/domain-translation-writer.js';

interface NutritionWriterState {
  nutrients: Map<string, PlannedNutrient>;
  nutrientIds: Map<string, string>;
  preparedNutrients: PlannedNutrient[];
  source: CatalogImportFoodSource | null;
  writtenFoods: number;
  writtenPortions: number;
  observedFoods: number;
  observedPortions: number;
}

/**
 * Nutrition writer. USDA and CNF foods are written as ReferenceEntity,
 * FoodProfile, and SourceRecord rows, with nutrients and portions.
 */
export class NutritionTranslationWriter implements DomainTranslationWriter<CatalogTranslationPlan> {
  readonly domain = 'nutrition';

  constructor(
    private readonly prisma: PrismaClient,
    private readonly linkedFoods?: {
      rebuildAfterImport: (
        source: string,
        options: { lockAlreadyHeld: boolean },
      ) => Promise<unknown>;
    },
  ) {}

  createState(): NutritionWriterState {
    return {
      nutrients: new Map(),
      nutrientIds: new Map(),
      preparedNutrients: [],
      source: null,
      writtenFoods: 0,
      writtenPortions: 0,
      observedFoods: 0,
      observedPortions: 0,
    };
  }

  observePlan(plan: CatalogTranslationPlan, state: DomainWriterState): void {
    const nutrition = asNutritionState(state);
    nutrition.source = plan.source;
    nutrition.observedFoods += plan.foods.length;
    nutrition.observedPortions += plan.foods.reduce(
      (total, food) => total + food.portions.length,
      0,
    );
    for (const nutrient of plan.nutrients) {
      nutrition.nutrients.set(nutrient.code, nutrient);
    }
  }

  finishObserve(state: DomainWriterState): void {
    const nutrition = asNutritionState(state);
    addParentNutrients(nutrition.nutrients);
    nutrition.preparedNutrients = [...nutrition.nutrients.values()].sort(
      (left, right) => {
        if (left.displayOrder !== right.displayOrder) {
          return left.displayOrder - right.displayOrder;
        }
        return left.code.localeCompare(right.code);
      },
    );
  }

  async prepareImport(
    prisma: PrismaClient,
    context: DomainImportContext,
    state: DomainWriterState,
  ): Promise<void> {
    const nutrition = asNutritionState(state);
    const source = nutrition.source ?? sourceFromCode(context.sourceCode);
    const nutrients =
      nutrition.preparedNutrients.length > 0
        ? nutrition.preparedNutrients
        : [...nutrition.nutrients.values()];
    const written = await prisma.$transaction(
      async (tx) => writeCatalogNutrientDefinitions(tx, source, nutrients),
      { timeout: 120_000 },
    );
    nutrition.nutrientIds = written;
    nutrition.preparedNutrients = nutrients;
  }

  splitBatches(plan: CatalogTranslationPlan): CatalogTranslationPlan[] {
    return catalogFoodGroups(plan.foods).map((foods) => ({
      source: plan.source,
      nutrients: plan.nutrients,
      foods,
    }));
  }

  planSize(plan: CatalogTranslationPlan): number {
    return plan.foods.length;
  }

  async writeBatch(
    tx: Prisma.TransactionClient,
    context: DomainImportContext,
    plan: CatalogTranslationPlan,
    state: DomainWriterState,
  ): Promise<DomainBatchWriteResult> {
    const nutrition = asNutritionState(state);
    const source = plan.source;
    if (
      !isCatalogImportFoodSource(context.sourceCode) &&
      source !== context.sourceCode
    ) {
      throw new NutritionIngestionError(
        `Nutrition writer cannot write source ${plan.source} for ${context.sourceCode}.`,
      );
    }
    if (nutrition.nutrientIds.size === 0 && plan.nutrients.length > 0) {
      const written = await writeCatalogNutrientDefinitions(
        tx,
        source,
        plan.nutrients,
      );
      for (const [code, id] of written) {
        nutrition.nutrientIds.set(code, id);
      }
    }
    const existing = await existingFoodSourceIds(
      this.prisma,
      source,
      plan.foods.map((food) => food.sourceId),
    );
    const writeContext = await catalogWriteContext(tx, context);
    await writeCatalogFoodGroup(
      tx,
      source,
      plan.foods,
      nutrition.nutrientIds,
      writeContext,
    );
    let importedFoods = 0;
    let updatedFoods = 0;
    let importedNutrients = 0;
    let updatedNutrients = 0;
    let importedPortions = 0;
    let updatedPortions = 0;
    for (const food of plan.foods) {
      if (existing.has(food.sourceId)) {
        updatedFoods += 1;
        updatedNutrients += food.nutrients.length;
        updatedPortions += food.portions.length;
      } else {
        importedFoods += 1;
        importedNutrients += food.nutrients.length;
        importedPortions += food.portions.length;
      }
    }
    nutrition.writtenFoods += plan.foods.length;
    nutrition.writtenPortions += importedPortions + updatedPortions;
    return {
      imported: {
        foods: importedFoods,
        foodNutrients: importedNutrients,
        portions: importedPortions,
      },
      updated: {
        foods: updatedFoods,
        foodNutrients: updatedNutrients,
        portions: updatedPortions,
      },
      processedRows: plan.foods.length,
      entityCounts: {
        foods: importedFoods + updatedFoods,
        portions: importedPortions + updatedPortions,
      },
    };
  }

  summarizePlan(
    plan: CatalogTranslationPlan,
    state: DomainWriterState,
  ): DomainImportSummary {
    const nutrition = asNutritionState(state);
    const foods = plan.foods.length;
    const portions = plan.foods.reduce(
      (total, food) => total + food.portions.length,
      0,
    );
    const nutrientDefinitions =
      nutrition.preparedNutrients.length || plan.nutrients.length;
    return {
      entityCounts: {
        foods,
        nutrientDefinitions,
        portions,
      },
      totalImportedCount: foods,
    };
  }

  summarizeImport(state: DomainWriterState): DomainImportSummary {
    const nutrition = asNutritionState(state);
    return {
      entityCounts: {
        foods: nutrition.observedFoods || nutrition.writtenFoods,
        nutrientDefinitions:
          nutrition.preparedNutrients.length || nutrition.nutrientIds.size,
        portions: nutrition.observedPortions || nutrition.writtenPortions,
      },
      totalImportedCount: nutrition.observedFoods || nutrition.writtenFoods,
    };
  }

  async afterImport(
    context: DomainImportContext & { succeeded: boolean },
  ): Promise<void> {
    if (this.linkedFoods === undefined) {
      return;
    }
    await this.linkedFoods.rebuildAfterImport(context.sourceCode, {
      lockAlreadyHeld: true,
    });
  }
}

function asNutritionState(state: DomainWriterState): NutritionWriterState {
  return state as NutritionWriterState;
}

function sourceFromCode(code: string): CatalogImportFoodSource {
  if (!isCatalogImportFoodSource(code)) {
    throw new NutritionIngestionError(
      `Nutrition writer does not support source ${code}.`,
    );
  }
  return code;
}

function addParentNutrients(plans: Map<string, PlannedNutrient>): void {
  const pending = [...plans.values()];
  for (const nutrient of pending) {
    let parentCode = nutrient.parentCode;
    while (parentCode !== null) {
      if (!plans.has(parentCode)) {
        const parent = canonicalNutrientByCode(parentCode);
        if (parent === undefined) {
          throw new NutritionIngestionError(
            `Canonical nutrient ${nutrient.code} names unknown parent ${parentCode}.`,
          );
        }
        plans.set(parent.code, {
          code: parent.code,
          name: parent.name,
          unit: parent.unit,
          displayTier: parent.displayTier,
          parentCode: parent.parentCode,
          displayOrder: parent.displayOrder,
          legacyCodes: parent.usdaNbrs,
        });
      }
      parentCode = plans.get(parentCode)?.parentCode ?? null;
    }
  }
}

async function existingFoodSourceIds(
  prisma: PrismaClient,
  source: CatalogImportFoodSource,
  sourceIds: readonly string[],
): Promise<Set<string>> {
  if (sourceIds.length === 0) {
    return new Set();
  }
  const rows = await prisma.sourceRecord.findMany({
    where: {
      sourceCode: source,
      sourceRecordId: { in: [...sourceIds] },
    },
    select: { sourceRecordId: true },
  });
  return new Set(rows.map((row) => row.sourceRecordId));
}

async function catalogWriteContext(
  tx: Prisma.TransactionClient,
  context: DomainImportContext,
): Promise<{
  importId: string | null;
  datasetVersion: string;
  transformationVersion: string;
}> {
  if (context.importId.trim() === '') {
    throw new NutritionIngestionError(
      'Nutrition writer needs an import id to store provenance.',
    );
  }
  const imported = await tx.referenceImport.findUnique({
    where: { id: context.importId },
    select: { datasetVersion: true, transformationVersion: true },
  });
  if (imported === null) {
    throw new NutritionIngestionError(
      `Reference import ${context.importId} was not found.`,
    );
  }
  return {
    importId: context.importId,
    datasetVersion: imported.datasetVersion,
    transformationVersion: imported.transformationVersion,
  };
}
