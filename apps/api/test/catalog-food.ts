import type { Prisma, PrismaClient } from '../src/generated/prisma/client.js';

export interface CatalogFoodSeed {
  name: string;
  source: string;
  sourceId: string;
  description?: string | null;
  category?: string | null;
  brand?: string | null;
  sourceDataset?: string | null;
  householdId?: string | null;
  createdById?: string | null;
  scientificName?: string | null;
  isPackaged?: boolean;
  nutrients?:
    | {
        nutrientId: string;
        amountPer100g: string | number;
      }[]
    | {
        create: {
          nutrientId: string;
          amountPer100g: string | number;
        }[];
      };
  portions?:
    | {
        description: string;
        gramWeight: string | number;
        volumeAmount?: string | number | null;
        volumeUnit?: string | null;
        position?: number;
      }[]
    | {
        create: {
          description: string;
          gramWeight: string | number;
          volumeAmount?: string | number | null;
          volumeUnit?: string | null;
          position?: number;
        }[];
      };
}

export interface CatalogFoodRow {
  id: string;
  name: string;
  description: string | null;
  source: string;
  sourceId: string;
  category: string | null;
  brand: string | null;
  sourceDataset: string | null;
  householdId: string | null;
  deletedAt: Date | null;
  createdById: string | null;
  scientificName: string | null;
  isPackaged: boolean;
  createdAt: Date;
  updatedAt: Date;
  nutrients: {
    id: string;
    nutrientId: string;
    amountPer100g: Prisma.Decimal;
    nutrient: {
      code: string;
      name: string;
      unit: string;
      parentCode: string | null;
    };
  }[];
  portions: {
    id: string;
    description: string;
    gramWeight: Prisma.Decimal;
    volumeAmount: Prisma.Decimal | null;
    volumeUnit: string | null;
    position: number;
  }[];
}

const foodInclude = {
  foodProfile: {
    include: {
      nutrients: { include: { nutrient: true } },
      portions: { orderBy: { position: 'asc' as const } },
    },
  },
  sourceRecords: { take: 1 },
} satisfies Prisma.ReferenceEntityInclude;

type LoadedFood = Prisma.ReferenceEntityGetPayload<{
  include: typeof foodInclude;
}>;

export async function createCatalogFood(
  prisma: PrismaClient,
  input: CatalogFoodSeed | { data: CatalogFoodSeed },
): Promise<CatalogFoodRow> {
  const seed = 'data' in input ? input.data : input;
  return createCatalogFoodFromSeed(prisma, seed);
}

async function createCatalogFoodFromSeed(
  prisma: PrismaClient,
  input: CatalogFoodSeed,
): Promise<CatalogFoodRow> {
  if (
    input.source === 'USER' &&
    (input.householdId === undefined || input.householdId === null)
  ) {
    throw new Error('ReferenceEntity_household_scope_check');
  }
  if (input.source !== 'USER' && input.householdId) {
    throw new Error('ReferenceEntity_household_scope_check');
  }
  const householdId = input.householdId ?? null;
  const entity = await prisma.referenceEntity.create({
    data: {
      entityKind: 'food',
      domain:
        input.source === 'USER' || input.source === 'VITA'
          ? 'core'
          : 'nutrition',
      householdId,
      canonicalName: input.name,
      description: input.description ?? null,
      scientificName: input.scientificName ?? null,
      createdById: input.createdById ?? null,
      updatedById: input.createdById ?? null,
      foodProfile: {
        create: {
          brand: input.brand ?? null,
          isPackaged: input.isPackaged === true,
          foodCategory: input.category ?? null,
          nutrients:
            nutrientRows(input.nutrients).length === 0
              ? undefined
              : {
                  create: nutrientRows(input.nutrients).map((nutrient) => ({
                    nutrientId: nutrient.nutrientId,
                    amountPer100g: nutrient.amountPer100g,
                    suppliedSourceCode: input.source,
                  })),
                },
          portions:
            portionRows(input.portions).length === 0
              ? undefined
              : {
                  create: portionRows(input.portions).map(
                    (portion, position) => ({
                      position: portion.position ?? position,
                      description: portion.description,
                      gramWeight: portion.gramWeight,
                      volumeAmount: portion.volumeAmount ?? null,
                      volumeUnit: portion.volumeUnit ?? null,
                      suppliedSourceCode: input.source,
                    }),
                  ),
                },
        },
      },
      sourceRecords: {
        create: {
          sourceCode: input.source,
          sourceRecordId: input.sourceId,
          entityKind: 'food',
          sourceDataset: input.sourceDataset ?? null,
          datasetVersion: input.source === 'USER' ? 'custom' : 'fixture',
          rawName: input.name,
          transformationVersion: 'fixture',
          transformations: ['fixture'],
          importedAt: new Date(),
        },
      },
    },
    include: foodInclude,
  });
  return toCatalogFoodRow(entity);
}

export async function findCatalogFoodBySource(
  prisma: PrismaClient,
  source: string,
  sourceId: string,
): Promise<CatalogFoodRow | null> {
  const record = await prisma.sourceRecord.findUnique({
    where: {
      sourceCode_sourceRecordId: {
        sourceCode: source,
        sourceRecordId: sourceId,
      },
    },
  });
  if (record?.canonicalEntityId === null || record === null) {
    return null;
  }
  return findCatalogFoodById(prisma, record.canonicalEntityId);
}

export async function findCatalogFoodBySourceOrThrow(
  prisma: PrismaClient,
  source: string,
  sourceId: string,
): Promise<CatalogFoodRow> {
  const food = await findCatalogFoodBySource(prisma, source, sourceId);
  if (food === null) {
    throw new Error(`Catalog food ${source}:${sourceId} was not found.`);
  }
  return food;
}

export async function findCatalogFoodById(
  prisma: PrismaClient,
  id: string,
): Promise<CatalogFoodRow | null> {
  const entity = await prisma.referenceEntity.findUnique({
    where: { id },
    include: foodInclude,
  });
  if (entity === null || entity.foodProfile === null) {
    return null;
  }
  return toCatalogFoodRow(entity);
}

export async function findCatalogFoodByIdOrThrow(
  prisma: PrismaClient,
  id: string,
): Promise<CatalogFoodRow> {
  const food = await findCatalogFoodById(prisma, id);
  if (food === null) {
    throw new Error(`Catalog food ${id} was not found.`);
  }
  return food;
}

export async function listCatalogFoods(
  prisma: PrismaClient,
  where: {
    source?: string;
    sourceId?: string;
    householdId?: string | null;
  } = {},
): Promise<CatalogFoodRow[]> {
  const records = await prisma.sourceRecord.findMany({
    where: {
      ...(where.source === undefined ? {} : { sourceCode: where.source }),
      ...(where.sourceId === undefined
        ? {}
        : { sourceRecordId: where.sourceId }),
      canonicalEntity: {
        entityKind: 'food',
        foodProfile: { isNot: null },
        ...(where.householdId === undefined
          ? {}
          : { householdId: where.householdId }),
      },
    },
    select: { canonicalEntityId: true },
  });
  const ids = records
    .map((row) => row.canonicalEntityId)
    .filter((id): id is string => id !== null);
  const foods: CatalogFoodRow[] = [];
  for (const id of ids) {
    const food = await findCatalogFoodById(prisma, id);
    if (food !== null) {
      foods.push(food);
    }
  }
  return foods;
}

export async function countCatalogFoods(
  prisma: PrismaClient,
  where: { source?: string; sourceId?: string } = {},
): Promise<number> {
  return prisma.sourceRecord.count({
    where: {
      ...(where.source === undefined ? {} : { sourceCode: where.source }),
      ...(where.sourceId === undefined
        ? {}
        : { sourceRecordId: where.sourceId }),
      canonicalEntity: {
        entityKind: 'food',
        foodProfile: { isNot: null },
      },
    },
  });
}

type CatalogFoodDeleteWhere = {
  id?: string | { in: string[] };
  householdId?: string | null | { in: string[] };
  source?: string;
  sourceId?:
    | string
    | {
        startsWith?: string;
        contains?: string;
        in?: string[];
        gte?: string;
        lte?: string;
      };
  OR?: {
    householdId?: string | null | { in: string[] };
    source?: string;
    sourceId?:
      | string
      | {
          startsWith?: string;
          contains?: string;
          in?: string[];
          gte?: string;
          lte?: string;
        };
    id?: string | { in: string[] };
  }[];
};

export async function deleteCatalogFoods(
  prisma: PrismaClient,
  where: CatalogFoodDeleteWhere | { where: CatalogFoodDeleteWhere } = {},
): Promise<void> {
  const filter = 'where' in where ? where.where : where;
  return deleteCatalogFoodsWhere(prisma, filter);
}

async function deleteCatalogFoodsWhere(
  prisma: PrismaClient,
  where: CatalogFoodDeleteWhere = {},
): Promise<void> {
  const clauses =
    where.OR === undefined
      ? [where]
      : where.OR.map((clause) => ({ ...where, ...clause, OR: undefined }));
  const ids = new Set<string>();
  for (const clause of clauses) {
    const entities = await prisma.referenceEntity.findMany({
      where: {
        entityKind: 'food',
        ...(clause.id === undefined ? {} : { id: clause.id }),
        ...(clause.householdId === undefined
          ? {}
          : { householdId: clause.householdId }),
        ...(clause.source === undefined && clause.sourceId === undefined
          ? {}
          : {
              sourceRecords: {
                some: {
                  ...(clause.source === undefined
                    ? {}
                    : { sourceCode: clause.source }),
                  ...(clause.sourceId === undefined
                    ? {}
                    : typeof clause.sourceId === 'string'
                      ? { sourceRecordId: clause.sourceId }
                      : {
                          sourceRecordId: {
                            ...(clause.sourceId.startsWith === undefined
                              ? {}
                              : { startsWith: clause.sourceId.startsWith }),
                            ...(clause.sourceId.contains === undefined
                              ? {}
                              : { contains: clause.sourceId.contains }),
                            ...(clause.sourceId.in === undefined
                              ? {}
                              : { in: clause.sourceId.in }),
                            ...(clause.sourceId.gte === undefined
                              ? {}
                              : { gte: clause.sourceId.gte }),
                            ...(clause.sourceId.lte === undefined
                              ? {}
                              : { lte: clause.sourceId.lte }),
                          },
                        }),
                },
              },
            }),
      },
      select: { id: true },
    });
    for (const row of entities) {
      ids.add(row.id);
    }
  }
  const idList = [...ids];
  if (idList.length === 0) {
    return;
  }
  await deleteCatalogFoodIds(prisma, idList);
}

async function deleteCatalogFoodIds(
  prisma: PrismaClient,
  ids: string[],
): Promise<void> {
  await prisma.linkedFoodNutrient.deleteMany({
    where: { suppliedFoodId: { in: ids } },
  });
  await prisma.linkedFoodPortion.deleteMany({
    where: { suppliedFoodId: { in: ids } },
  });
  await prisma.linkedFoodMember.deleteMany({ where: { foodId: { in: ids } } });
  await prisma.entityClassification.deleteMany({
    where: { entityId: { in: ids } },
  });
  await prisma.entityAlias.deleteMany({ where: { entityId: { in: ids } } });
  await prisma.entityIdentifier.deleteMany({
    where: { entityId: { in: ids } },
  });
  await prisma.sourceRecord.deleteMany({
    where: { canonicalEntityId: { in: ids } },
  });
  await prisma.foodNutrient.deleteMany({ where: { entityId: { in: ids } } });
  await prisma.foodPortion.deleteMany({ where: { entityId: { in: ids } } });
  await prisma.foodProfile.deleteMany({ where: { entityId: { in: ids } } });
  await prisma.referenceEntity.deleteMany({ where: { id: { in: ids } } });
}

function nutrientRows(
  nutrients: CatalogFoodSeed['nutrients'],
): { nutrientId: string; amountPer100g: string | number }[] {
  if (nutrients === undefined) {
    return [];
  }
  return Array.isArray(nutrients) ? nutrients : nutrients.create;
}

function portionRows(portions: CatalogFoodSeed['portions']): {
  description: string;
  gramWeight: string | number;
  volumeAmount?: string | number | null;
  volumeUnit?: string | null;
  position?: number;
}[] {
  if (portions === undefined) {
    return [];
  }
  return Array.isArray(portions) ? portions : portions.create;
}

function toCatalogFoodRow(entity: LoadedFood): CatalogFoodRow {
  const profile = entity.foodProfile;
  if (profile === null) {
    throw new Error(`Food ${entity.id} has no FoodProfile.`);
  }
  const record = entity.sourceRecords[0];
  return {
    id: entity.id,
    name: entity.canonicalName,
    description: entity.description,
    source: record?.sourceCode ?? '',
    sourceId: record?.sourceRecordId ?? entity.id,
    category: profile.foodCategory,
    brand: profile.brand,
    sourceDataset: record?.sourceDataset ?? null,
    householdId: entity.householdId,
    deletedAt: entity.deletedAt,
    createdById: entity.createdById,
    scientificName: entity.scientificName,
    isPackaged: profile.isPackaged,
    createdAt: entity.createdAt,
    updatedAt: entity.updatedAt,
    nutrients: profile.nutrients.map((row) => ({
      ...row,
      nutrient: {
        code: row.nutrient.code,
        name: row.nutrient.name,
        unit: row.nutrient.unit,
        parentCode: row.nutrient.parentCode,
      },
    })),
    portions: profile.portions,
  };
}

type SourceIdFilter =
  string | { in?: string[]; gte?: string; lte?: string; startsWith?: string };

interface CatalogFoodQueryWhere {
  id?: string;
  name?: string;
  source?: string;
  sourceId?: SourceIdFilter;
  householdId?: string | null;
  deletedAt?: Date | null;
  source_sourceId?: { source: string; sourceId: string };
}

export function catalogFoods(prisma: PrismaClient) {
  return {
    async findUnique(args: {
      where: CatalogFoodQueryWhere;
      include?: unknown;
    }): Promise<CatalogFoodRow | null> {
      return findCatalogFoodByWhere(prisma, args.where);
    },
    async findUniqueOrThrow(args: {
      where: CatalogFoodQueryWhere;
      include?: unknown;
    }): Promise<CatalogFoodRow> {
      const food = await findCatalogFoodByWhere(prisma, args.where);
      if (food === null) {
        throw new Error('Catalog food was not found.');
      }
      return food;
    },
    async findFirst(args: {
      where: CatalogFoodQueryWhere;
    }): Promise<CatalogFoodRow | null> {
      const rows = await listCatalogFoodsByWhere(prisma, args.where);
      return rows[0] ?? null;
    },
    async findMany(
      args: {
        where?: CatalogFoodQueryWhere;
        include?: unknown;
        select?: unknown;
        orderBy?: unknown;
      } = {},
    ): Promise<CatalogFoodRow[]> {
      const rows = await listCatalogFoodsByWhere(prisma, args.where ?? {});
      return rows.sort((left, right) =>
        left.sourceId.localeCompare(right.sourceId),
      );
    },
    async count(args: { where?: CatalogFoodQueryWhere } = {}): Promise<number> {
      return (await listCatalogFoodsByWhere(prisma, args.where ?? {})).length;
    },
    async createMany(args: { data: CatalogFoodSeed[] }): Promise<void> {
      for (const row of args.data) {
        await createCatalogFood(prisma, row);
      }
    },
  };
}

async function findCatalogFoodByWhere(
  prisma: PrismaClient,
  where: CatalogFoodQueryWhere,
): Promise<CatalogFoodRow | null> {
  if (where.id !== undefined) {
    return findCatalogFoodById(prisma, where.id);
  }
  if (where.source_sourceId !== undefined) {
    return findCatalogFoodBySource(
      prisma,
      where.source_sourceId.source,
      where.source_sourceId.sourceId,
    );
  }
  const rows = await listCatalogFoodsByWhere(prisma, where);
  return rows[0] ?? null;
}

async function listCatalogFoodsByWhere(
  prisma: PrismaClient,
  where: CatalogFoodQueryWhere,
): Promise<CatalogFoodRow[]> {
  const source = where.source_sourceId?.source ?? where.source;
  const sourceId =
    where.source_sourceId?.sourceId ??
    (typeof where.sourceId === 'string' ? where.sourceId : undefined);
  const records = await prisma.sourceRecord.findMany({
    where: {
      ...(source === undefined ? {} : { sourceCode: source }),
      ...(sourceId === undefined
        ? typeof where.sourceId === 'object'
          ? { sourceRecordId: where.sourceId }
          : {}
        : { sourceRecordId: sourceId }),
      canonicalEntity: {
        entityKind: 'food',
        foodProfile: { isNot: null },
        ...(where.id === undefined ? {} : { id: where.id }),
        ...(where.householdId === undefined
          ? {}
          : { householdId: where.householdId }),
        ...(where.name === undefined ? {} : { canonicalName: where.name }),
        ...(where.deletedAt === undefined
          ? {}
          : { deletedAt: where.deletedAt }),
      },
    },
    select: { canonicalEntityId: true },
  });
  const foods: CatalogFoodRow[] = [];
  for (const record of records) {
    if (record.canonicalEntityId === null) {
      continue;
    }
    const food = await findCatalogFoodById(prisma, record.canonicalEntityId);
    if (food !== null) {
      foods.push(food);
    }
  }
  return foods;
}
