import { randomUUID } from 'node:crypto';
import {
  Prisma,
  type Prisma as PrismaTypes,
} from '../generated/prisma/client.js';
import {
  CNF_FOOD_GROUP_SCHEME,
  USDA_FOOD_CATEGORY_SCHEME,
  type CatalogImportFoodSource,
  type CatalogWriteContext,
  type PlannedFood,
} from './catalog-plan.js';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';
import { usdaWriteChunkSize } from './nutrition-write.js';

const ID_CHUNK = 5_000;

interface SavedFood {
  entityId: string;
  sourceRecordPk: string;
}

/**
 * Write one group of imported foods as ReferenceEntity + FoodProfile +
 * SourceRecord rows, with nutrients and portions in the same transaction.
 * Identity is `(sourceCode, sourceRecordId)`. USER foods and another
 * source's foods are not modified. Existing ids are preserved.
 */
export async function writeImportedFoodGroup(
  tx: PrismaTypes.TransactionClient,
  source: CatalogImportFoodSource,
  foods: readonly PlannedFood[],
  nutrientIds: ReadonlyMap<string, string>,
  context: CatalogWriteContext,
): Promise<void> {
  if (foods.length === 0) {
    return;
  }
  await ensureClassificationSchemes(tx, foods);
  const saved = await upsertImportedFoods(tx, source, foods, context);
  const entityIds = [...saved.values()].map((row) => row.entityId);
  await deleteFoodNutrientsAndPortions(tx, entityIds);
  await replaceSourceAssociations(tx, foods, saved);

  const nutrientRows: PrismaTypes.FoodNutrientCreateManyInput[] = [];
  const portionRows: PrismaTypes.FoodPortionCreateManyInput[] = [];
  for (const food of foods) {
    const row = saved.get(food.sourceId);
    if (row === undefined) {
      throw new NutritionIngestionError(
        `${source} food ${food.sourceId} was not saved.`,
      );
    }
    for (const nutrient of food.nutrients) {
      const nutrientId = nutrientIds.get(nutrient.code);
      if (nutrientId === undefined) {
        throw new NutritionIngestionError(
          `Nutrient ${nutrient.code} was not saved.`,
        );
      }
      nutrientRows.push({
        entityId: row.entityId,
        nutrientId,
        amountPer100g: nutrient.amountPer100g,
        suppliedSourceCode: source,
        suppliedSourceRecordId: row.sourceRecordPk,
      });
    }
    for (const portion of food.portions) {
      portionRows.push({
        entityId: row.entityId,
        position: portion.position,
        description: portion.description,
        gramWeight: portion.gramWeight,
        volumeAmount: portion.volumeAmount,
        volumeUnit: portion.volumeUnit,
        suppliedSourceCode: source,
        suppliedSourceRecordId: row.sourceRecordPk,
      });
    }
  }
  await writeChunks(nutrientRows, 5, (data) =>
    tx.foodNutrient.createMany({ data }),
  );
  await writeChunks(portionRows, 9, (data) =>
    tx.foodPortion.createMany({ data }),
  );
}

async function upsertImportedFoods(
  tx: PrismaTypes.TransactionClient,
  source: CatalogImportFoodSource,
  foods: readonly PlannedFood[],
  context: CatalogWriteContext,
): Promise<Map<string, SavedFood>> {
  const saved = new Map<string, SavedFood>();
  const existing = await findExistingSourceRecords(tx, source, foods);
  const existingBySourceId = new Map(
    existing.map((row) => [row.sourceRecordId, row]),
  );

  const existingEntityIds = existing
    .map((row) => row.canonicalEntityId)
    .filter((id): id is string => id !== null);
  const existingEntities =
    existingEntityIds.length === 0
      ? []
      : await tx.referenceEntity.findMany({
          where: { id: { in: existingEntityIds } },
        });
  const entityById = new Map(existingEntities.map((row) => [row.id, row]));
  const otherSourceCounts =
    existingEntityIds.length === 0
      ? []
      : await tx.sourceRecord.groupBy({
          by: ['canonicalEntityId'],
          where: { canonicalEntityId: { in: existingEntityIds } },
          _count: { _all: true },
        });
  const sourceCountByEntity = new Map(
    otherSourceCounts.map((row) => [row.canonicalEntityId, row._count._all]),
  );

  for (const food of foods) {
    const current = existingBySourceId.get(food.sourceId);
    if (current === undefined) {
      continue;
    }
    if (current.canonicalEntityId === null) {
      throw new NutritionIngestionError(
        `${source} food ${food.sourceId} has no catalog entity.`,
      );
    }
    const entity = entityById.get(current.canonicalEntityId);
    if (entity === undefined) {
      throw new NutritionIngestionError(
        `${source} food ${food.sourceId} catalog entity is missing.`,
      );
    }
    if (entity.householdId !== null) {
      throw new NutritionIngestionError(
        `An import cannot overwrite a custom household food.`,
      );
    }
    if ((sourceCountByEntity.get(entity.id) ?? 0) > 1) {
      throw new NutritionIngestionError(
        `${source} food ${food.sourceId} shares an entity with another source record.`,
      );
    }
    saved.set(food.sourceId, {
      entityId: entity.id,
      sourceRecordPk: current.id,
    });
  }

  const updates = foods.filter((food) => existingBySourceId.has(food.sourceId));
  await writeChunks(updates, 6, async (chunk) => {
    const values = Prisma.join(
      chunk.map((food) => {
        const current = existingBySourceId.get(food.sourceId);
        return Prisma.sql`(${current?.canonicalEntityId}::uuid, ${food.name}::text, ${food.scientificName ?? null}::text, ${plannedDescription(food)}::text, ${food.brand}::text, ${food.isPackaged === true}::boolean, ${food.category}::text)`;
      }),
    );
    await tx.$executeRaw`
      UPDATE "ReferenceEntity" AS entity
      SET
        "canonicalName" = data.name,
        "scientificName" = data.scientific_name,
        "description" = data.description,
        "householdId" = NULL,
        "deletedAt" = NULL,
        "updatedAt" = NOW()
      FROM (VALUES ${values}) AS data(id, name, scientific_name, description, brand, is_packaged, category)
      WHERE entity.id = data.id
    `;
    await tx.$executeRaw`
      UPDATE "FoodProfile" AS profile
      SET
        "brand" = data.brand,
        "isPackaged" = data.is_packaged,
        "foodCategory" = data.category,
        "updatedAt" = NOW()
      FROM (VALUES ${values}) AS data(id, name, scientific_name, description, brand, is_packaged, category)
      WHERE profile."entityId" = data.id
    `;
  });
  await writeChunks(updates, 8, async (chunk) => {
    const values = Prisma.join(
      chunk.map((food) => {
        const current = existingBySourceId.get(food.sourceId);
        const write = sourceRecordWrite(food, context);
        return Prisma.sql`(${current?.id}::uuid, ${food.name}::text, ${write.sourceDataset}::text, ${write.importId}::uuid, ${write.datasetVersion}::text, ${write.rawPayloadHash}::text, ${write.transformationVersion}::text, ${JSON.stringify(write.transformations)}::jsonb)`;
      }),
    );
    await tx.$executeRaw`
      UPDATE "SourceRecord" AS record
      SET
        "rawName" = data.raw_name,
        "sourceDataset" = data.source_dataset,
        "importId" = data.import_id,
        "datasetVersion" = data.dataset_version,
        "rawPayloadHash" = data.payload_hash,
        "transformationVersion" = data.transformation_version,
        "transformations" = data.transformations,
        "importedAt" = NOW(),
        "updatedAt" = NOW()
      FROM (VALUES ${values}) AS data(id, raw_name, source_dataset, import_id, dataset_version, payload_hash, transformation_version, transformations)
      WHERE record.id = data.id
    `;
  });

  const created = foods.filter((food) => !saved.has(food.sourceId));
  const assigned = created.map((food) => ({
    food,
    entityId: randomUUID(),
    sourceRecordPk: randomUUID(),
  }));
  await writeChunks(
    assigned.map((row) => ({
      id: row.entityId,
      entityKind: 'food',
      domain: 'nutrition',
      householdId: null,
      canonicalName: row.food.name,
      scientificName: row.food.scientificName ?? null,
      description: plannedDescription(row.food),
    })),
    7,
    (data) => tx.referenceEntity.createMany({ data }),
  );
  await writeChunks(
    assigned.map((row) => profileWrite(row.entityId, row.food)),
    4,
    (data) => tx.foodProfile.createMany({ data }),
  );
  await writeChunks(
    assigned.map((row) => ({
      id: row.sourceRecordPk,
      sourceCode: source,
      sourceRecordId: row.food.sourceId,
      entityKind: 'food',
      canonicalEntityId: row.entityId,
      rawName: row.food.name,
      ...sourceRecordWrite(row.food, context),
    })),
    12,
    (data) => tx.sourceRecord.createMany({ data }),
  );
  for (const row of assigned) {
    saved.set(row.food.sourceId, {
      entityId: row.entityId,
      sourceRecordPk: row.sourceRecordPk,
    });
  }
  return saved;
}

function profileWrite(entityId: string, food: PlannedFood) {
  return {
    entityId,
    brand: food.brand,
    isPackaged: food.isPackaged === true,
    foodCategory: food.category,
  };
}

function sourceRecordWrite(food: PlannedFood, context: CatalogWriteContext) {
  return {
    sourceDataset: food.sourceDataset ?? null,
    importId: context.importId,
    datasetVersion: context.datasetVersion,
    rawPayloadHash: food.rawPayloadHash ?? null,
    transformationVersion: context.transformationVersion,
    transformations: [
      ...(food.transformations ?? [context.transformationVersion]),
    ],
    importedAt: new Date(),
  };
}

function plannedDescription(food: PlannedFood): string | null {
  return food.description ?? null;
}

async function findExistingSourceRecords(
  tx: PrismaTypes.TransactionClient,
  source: CatalogImportFoodSource,
  foods: readonly PlannedFood[],
): Promise<
  { id: string; sourceRecordId: string; canonicalEntityId: string | null }[]
> {
  const found: {
    id: string;
    sourceRecordId: string;
    canonicalEntityId: string | null;
  }[] = [];
  const sourceIds = foods.map((food) => food.sourceId);
  for (let index = 0; index < sourceIds.length; index += ID_CHUNK) {
    const chunk = sourceIds.slice(index, index + ID_CHUNK);
    const rows = await tx.sourceRecord.findMany({
      where: {
        sourceCode: source,
        sourceRecordId: { in: chunk },
      },
      select: { id: true, sourceRecordId: true, canonicalEntityId: true },
    });
    found.push(...rows);
  }
  return found;
}

async function deleteFoodNutrientsAndPortions(
  tx: PrismaTypes.TransactionClient,
  entityIds: readonly string[],
): Promise<void> {
  for (let index = 0; index < entityIds.length; index += ID_CHUNK) {
    const chunk = entityIds.slice(index, index + ID_CHUNK);
    await tx.foodNutrient.deleteMany({ where: { entityId: { in: chunk } } });
    await tx.foodPortion.deleteMany({ where: { entityId: { in: chunk } } });
  }
}

async function replaceSourceAssociations(
  tx: PrismaTypes.TransactionClient,
  foods: readonly PlannedFood[],
  saved: ReadonlyMap<string, SavedFood>,
): Promise<void> {
  const recordIds = [...saved.values()].map((row) => row.sourceRecordPk);
  for (let index = 0; index < recordIds.length; index += ID_CHUNK) {
    const chunk = recordIds.slice(index, index + ID_CHUNK);
    await tx.entityIdentifier.deleteMany({
      where: { sourceRecordId: { in: chunk } },
    });
    await tx.entityAlias.deleteMany({
      where: { sourceRecordId: { in: chunk } },
    });
    await tx.entityClassification.deleteMany({
      where: { sourceRecordId: { in: chunk } },
    });
  }

  const identifiers: PrismaTypes.EntityIdentifierCreateManyInput[] = [];
  const aliases: PrismaTypes.EntityAliasCreateManyInput[] = [];
  const classifications: PrismaTypes.EntityClassificationCreateManyInput[] = [];
  const termCache = new Map<string, string>();
  for (const food of foods) {
    const row = saved.get(food.sourceId);
    if (row === undefined) {
      continue;
    }
    for (const identifier of food.identifiers ?? []) {
      identifiers.push({
        entityId: row.entityId,
        scheme: identifier.scheme,
        value: identifier.value,
        sourceRecordId: row.sourceRecordPk,
        sourceLocalKey: identifier.sourceLocalKey,
      });
    }
    for (const alias of food.aliases ?? []) {
      aliases.push({
        entityId: row.entityId,
        alias: alias.alias,
        aliasType: alias.aliasType,
        locale: alias.locale,
        sourceRecordId: row.sourceRecordPk,
        sourceLocalKey: alias.sourceLocalKey,
      });
    }
    if (food.classification !== undefined && food.classification !== null) {
      const cacheKey = `${food.classification.schemeCode}:${food.classification.termCode}`;
      let termId = termCache.get(cacheKey);
      if (termId === undefined) {
        termId = await termIdFor(tx, food.classification);
        termCache.set(cacheKey, termId);
      }
      classifications.push({
        entityId: row.entityId,
        termId,
        sourceRecordId: row.sourceRecordPk,
        sourceLocalKey: food.classification.sourceLocalKey,
      });
    }
  }
  await writeChunks(identifiers, 5, (data) =>
    tx.entityIdentifier.createMany({ data }),
  );
  await writeChunks(aliases, 6, (data) => tx.entityAlias.createMany({ data }));
  await writeChunks(classifications, 4, (data) =>
    tx.entityClassification.createMany({ data }),
  );
}

async function ensureClassificationSchemes(
  tx: PrismaTypes.TransactionClient,
  foods: readonly PlannedFood[],
): Promise<void> {
  const schemes = new Map<string, { name: string }>();
  for (const food of foods) {
    if (food.classification === undefined || food.classification === null) {
      continue;
    }
    schemes.set(food.classification.schemeCode, {
      name: schemeName(food.classification.schemeCode),
    });
  }
  for (const [code, scheme] of schemes) {
    await tx.classificationScheme.upsert({
      where: { code },
      create: {
        code,
        domain: 'nutrition',
        name: scheme.name,
        isHierarchical: false,
      },
      update: { name: scheme.name },
    });
  }
}

async function termIdFor(
  tx: PrismaTypes.TransactionClient,
  classification: NonNullable<PlannedFood['classification']>,
): Promise<string> {
  const scheme = await tx.classificationScheme.findUnique({
    where: { code: classification.schemeCode },
  });
  if (scheme === null) {
    throw new NutritionIngestionError(
      `Classification scheme ${classification.schemeCode} was not saved.`,
    );
  }
  const term = await tx.classificationTerm.upsert({
    where: {
      schemeId_code: { schemeId: scheme.id, code: classification.termCode },
    },
    create: {
      schemeId: scheme.id,
      code: classification.termCode,
      name: classification.termName,
    },
    update: { name: classification.termName },
  });
  return term.id;
}

function schemeName(code: string): string {
  if (code === USDA_FOOD_CATEGORY_SCHEME) {
    return 'USDA FoodData Central food category';
  }
  if (code === CNF_FOOD_GROUP_SCHEME) {
    return 'Canadian Nutrient File food group';
  }
  return code;
}

async function writeChunks<T>(
  rows: readonly T[],
  columnCount: number,
  write: (chunk: T[]) => Promise<unknown>,
): Promise<void> {
  if (rows.length === 0) {
    return;
  }
  const size = usdaWriteChunkSize(columnCount);
  for (let index = 0; index < rows.length; index += size) {
    await write(rows.slice(index, index + size));
  }
}
