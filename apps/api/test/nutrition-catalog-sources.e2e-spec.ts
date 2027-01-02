import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { NutritionIngestionError } from '../src/nutrition/nutrition-ingestion.error.js';
import type {
  CatalogImportFoodSource,
  PlannedFood,
  PlannedNutrient,
} from '../src/nutrition/catalog-plan.js';
import {
  writeCatalogFoodGroup,
  writeCatalogNutrientDefinitions,
} from '../src/nutrition/nutrition-write.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';
import {
  catalogFoods,
  createCatalogFood,
  deleteCatalogFoods,
} from './catalog-food.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the nutrition catalog source tests.',
  );
}

const SHARED_SOURCE_ID = 'shared-source-id';

describe('nutrition catalog sources', () => {
  let prisma: PrismaService;
  const run = crypto.randomUUID().slice(0, 8);
  const sourceId = `${SHARED_SOURCE_ID}-${run}`;
  const nutrientPrefix = `C${run.toUpperCase()}`;
  let householdId = '';
  let userId = '';
  let existingUsdaId = '';
  let existingUserFoodId = '';

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const households = new HouseholdRepository(prisma);
    const users = new UserRepository(prisma);
    const household = await households.create(`Catalog source ${run}`);
    householdId = household.id;
    const user = await users.create({
      username: `catalog-source-${run}`,
      displayName: 'Catalog source member',
      role: 'MEMBER',
      passwordHash: 'unused-catalog-source-hash',
    });
    userId = user.id;
    await households.addMember({
      userId: user.id,
      householdId: household.id,
      role: 'MEMBER',
    });

    const usda = await createCatalogFood(prisma, {
      data: {
        name: `Existing USDA ${run}`,
        source: 'USDA_FDC',
        sourceId: `existing-usda-${run}`,
        description: null,
      },
    });
    existingUsdaId = usda.id;
    const custom = await createCatalogFood(prisma, {
      data: {
        name: `Existing custom ${run}`,
        source: 'USER',
        sourceId,
        householdId,
        createdById: userId,
      },
    });
    existingUserFoodId = custom.id;
  });

  afterAll(async () => {
    if (prisma !== undefined) {
      await deleteCatalogFoods(prisma, {
        where: {
          OR: [
            { sourceId: { contains: run } },
            { id: { in: [existingUsdaId, existingUserFoodId] } },
          ],
        },
      });
      await prisma.nutrient.deleteMany({
        where: { code: { startsWith: nutrientPrefix } },
      });
      if (userId !== '') {
        await prisma.householdMember.deleteMany({ where: { userId } });
        await prisma.user.deleteMany({ where: { id: userId } });
      }
      if (householdId !== '') {
        await prisma.household.deleteMany({ where: { id: householdId } });
      }
      await prisma.$disconnect();
    }
  });

  it('keeps existing USDA and custom foods after the source migration', async () => {
    const usda = await catalogFoods(prisma).findUniqueOrThrow({
      where: { id: existingUsdaId },
    });
    const custom = await catalogFoods(prisma).findUniqueOrThrow({
      where: { id: existingUserFoodId },
    });
    expect(usda).toMatchObject({
      id: existingUsdaId,
      source: 'USDA_FDC',
      sourceId: `existing-usda-${run}`,
      householdId: null,
      name: `Existing USDA ${run}`,
    });
    expect(custom).toMatchObject({
      id: existingUserFoodId,
      source: 'USER',
      sourceId,
      householdId,
      name: `Existing custom ${run}`,
    });
  });

  it('rejects a CNF or Open Food Facts food that has a household id', async () => {
    await expect(
      createCatalogFood(prisma, {
        data: {
          name: `Bad CNF ${run}`,
          source: 'CNF',
          sourceId: `bad-cnf-${run}`,
          householdId,
        },
      }),
    ).rejects.toThrow();
    await expect(
      createCatalogFood(prisma, {
        data: {
          name: `Bad OFF ${run}`,
          source: 'OPEN_FOOD_FACTS',
          sourceId: `bad-off-${run}`,
          householdId,
        },
      }),
    ).rejects.toThrow();
  });

  it('writes USDA, CNF, and Open Food Facts foods with the same sourceId as separate rows', async () => {
    await writePlan(prisma, 'USDA_FDC', {
      nutrients: [nutrient(`${nutrientPrefix}KCAL`, 'Calories', 'kcal')],
      foods: [
        food(sourceId, `USDA shared ${run}`, `${nutrientPrefix}KCAL`, '10'),
      ],
    });
    await writePlan(prisma, 'CNF', {
      nutrients: [nutrient(`${nutrientPrefix}KCAL`, 'Energy', 'kcal')],
      foods: [
        {
          ...food(sourceId, `CNF shared ${run}`, `${nutrientPrefix}KCAL`, '11'),
          description: 'Canadian nutrient file row',
        },
      ],
    });
    await writePlan(prisma, 'OPEN_FOOD_FACTS', {
      nutrients: [nutrient(`${nutrientPrefix}KCAL`, 'Calories', 'kcal')],
      foods: [
        food(sourceId, `OFF shared ${run}`, `${nutrientPrefix}KCAL`, '12'),
      ],
    });

    const rows = await catalogFoods(prisma).findMany({
      where: { sourceId },
      orderBy: { source: 'asc' },
    });
    expect(rows).toHaveLength(4);
    expect(rows.map((row) => row.source).sort()).toEqual([
      'CNF',
      'OPEN_FOOD_FACTS',
      'USDA_FDC',
      'USER',
    ]);
    const usda = rows.find((row) => row.source === 'USDA_FDC');
    const cnf = rows.find((row) => row.source === 'CNF');
    const off = rows.find((row) => row.source === 'OPEN_FOOD_FACTS');
    const custom = rows.find((row) => row.source === 'USER');
    expect(usda?.name).toBe(`USDA shared ${run}`);
    expect(usda?.description).toBeNull();
    expect(cnf).toMatchObject({
      name: `CNF shared ${run}`,
      description: 'Canadian nutrient file row',
      householdId: null,
    });
    expect(off?.name).toBe(`OFF shared ${run}`);
    expect(custom?.id).toBe(existingUserFoodId);
    expect(custom?.name).toBe(`Existing custom ${run}`);
    expect(new Set(rows.map((row) => row.id)).size).toBe(4);

    const calories = await prisma.nutrient.findUniqueOrThrow({
      where: { code: `${nutrientPrefix}KCAL` },
    });
    expect(calories).toMatchObject({
      name: 'Calories',
      unit: 'kcal',
    });
  });

  it('re-writing one source keeps its food id and does not change the others', async () => {
    await writePlan(prisma, 'USDA_FDC', {
      nutrients: [nutrient(`${nutrientPrefix}KCAL`, 'Calories', 'kcal')],
      foods: [
        food(sourceId, `USDA shared ${run}`, `${nutrientPrefix}KCAL`, '10'),
      ],
    });
    await writePlan(prisma, 'CNF', {
      nutrients: [nutrient(`${nutrientPrefix}KCAL`, 'Energy', 'kcal')],
      foods: [
        food(sourceId, `CNF shared ${run}`, `${nutrientPrefix}KCAL`, '11'),
      ],
    });
    await writePlan(prisma, 'OPEN_FOOD_FACTS', {
      nutrients: [nutrient(`${nutrientPrefix}KCAL`, 'Calories', 'kcal')],
      foods: [
        food(sourceId, `OFF shared ${run}`, `${nutrientPrefix}KCAL`, '12'),
      ],
    });
    const before = await catalogFoods(prisma).findMany({
      where: { sourceId },
    });
    const cnfBefore = before.find((row) => row.source === 'CNF');
    const usdaBefore = before.find((row) => row.source === 'USDA_FDC');
    const offBefore = before.find((row) => row.source === 'OPEN_FOOD_FACTS');
    const userBefore = before.find((row) => row.source === 'USER');
    if (
      cnfBefore === undefined ||
      usdaBefore === undefined ||
      offBefore === undefined ||
      userBefore === undefined
    ) {
      throw new Error('Shared source foods were not written.');
    }

    await writePlan(prisma, 'CNF', {
      nutrients: [nutrient(`${nutrientPrefix}KCAL`, 'Energy', 'kcal')],
      foods: [
        food(
          sourceId,
          `CNF shared revised ${run}`,
          `${nutrientPrefix}KCAL`,
          '13',
        ),
      ],
    });

    const after = await catalogFoods(prisma).findMany({
      where: { sourceId },
      include: { nutrients: true },
    });
    const cnfAfter = after.find((row) => row.source === 'CNF');
    const usdaAfter = after.find((row) => row.source === 'USDA_FDC');
    const offAfter = after.find((row) => row.source === 'OPEN_FOOD_FACTS');
    const userAfter = after.find((row) => row.source === 'USER');
    expect(cnfAfter?.id).toBe(cnfBefore.id);
    expect(cnfAfter?.name).toBe(`CNF shared revised ${run}`);
    expect(usdaAfter).toMatchObject({
      id: usdaBefore.id,
      name: usdaBefore.name,
    });
    expect(offAfter).toMatchObject({
      id: offBefore.id,
      name: offBefore.name,
    });
    expect(userAfter).toMatchObject({
      id: userBefore.id,
      name: userBefore.name,
    });
    expect(after).toHaveLength(4);
  });

  it('keeps distinct nutrients distinct and rejects a conflicting unit from a new source', async () => {
    await writePlan(prisma, 'USDA_FDC', {
      nutrients: [nutrient(`${nutrientPrefix}KCAL`, 'Calories', 'kcal')],
      foods: [
        food(
          `usda-nutrient-${run}`,
          `USDA nutrient ${run}`,
          `${nutrientPrefix}KCAL`,
          '10',
        ),
      ],
    });
    await writePlan(prisma, 'CNF', {
      nutrients: [
        nutrient(`${nutrientPrefix}RET`, 'Retinol', 'mcg'),
        nutrient(`${nutrientPrefix}CAR`, 'Beta-carotene', 'mcg'),
      ],
      foods: [
        {
          sourceId: `cnf-nutrients-${run}`,
          name: `CNF nutrients ${run}`,
          category: null,
          brand: null,
          nutrients: [
            { code: `${nutrientPrefix}RET`, amountPer100g: '5' },
            { code: `${nutrientPrefix}CAR`, amountPer100g: '8' },
          ],
          portions: [],
        },
      ],
    });
    const distinct = await prisma.nutrient.findMany({
      where: {
        code: { in: [`${nutrientPrefix}RET`, `${nutrientPrefix}CAR`] },
      },
      orderBy: { code: 'asc' },
    });
    expect(distinct.map((row) => row.code)).toEqual([
      `${nutrientPrefix}CAR`,
      `${nutrientPrefix}RET`,
    ]);

    await expect(
      writePlan(prisma, 'OPEN_FOOD_FACTS', {
        nutrients: [nutrient(`${nutrientPrefix}KCAL`, 'Energy', 'kJ')],
        foods: [
          food(
            `off-conflict-${run}`,
            `OFF conflict ${run}`,
            `${nutrientPrefix}KCAL`,
            '40',
          ),
        ],
      }),
    ).rejects.toThrow(NutritionIngestionError);
    await expect(
      writePlan(prisma, 'OPEN_FOOD_FACTS', {
        nutrients: [nutrient(`${nutrientPrefix}KCAL`, 'Energy', 'kJ')],
        foods: [
          food(
            `off-conflict-${run}`,
            `OFF conflict ${run}`,
            `${nutrientPrefix}KCAL`,
            '40',
          ),
        ],
      }),
    ).rejects.toThrow(
      `Nutrient ${nutrientPrefix}KCAL is already defined as Calories (kcal). OPEN_FOOD_FACTS cannot write unit kJ.`,
    );

    const unchanged = await prisma.nutrient.findUniqueOrThrow({
      where: { code: `${nutrientPrefix}KCAL` },
    });
    expect(unchanged).toMatchObject({ name: 'Calories', unit: 'kcal' });
    const missing = await catalogFoods(prisma).findUnique({
      where: {
        source_sourceId: {
          source: 'OPEN_FOOD_FACTS',
          sourceId: `off-conflict-${run}`,
        },
      },
    });
    expect(missing).toBeNull();
  });
});

async function writePlan(
  prisma: PrismaService,
  source: CatalogImportFoodSource,
  plan: { nutrients: PlannedNutrient[]; foods: PlannedFood[] },
): Promise<void> {
  const nutrientIds = await prisma.$transaction((tx) =>
    writeCatalogNutrientDefinitions(tx, source, plan.nutrients),
  );
  await prisma.$transaction((tx) =>
    writeCatalogFoodGroup(tx, source, plan.foods, nutrientIds, {
      importId: null,
      datasetVersion: 'catalog-sources-fixture',
      transformationVersion: 'test-1',
    }),
  );
}

function nutrient(code: string, name: string, unit: string): PlannedNutrient {
  return {
    code,
    name,
    unit,
    displayTier: 'detailed',
    parentCode: null,
    displayOrder: 100000,
    legacyCodes: [],
  };
}

function food(
  sourceId: string,
  name: string,
  nutrientCode: string,
  amountPer100g: string,
): PlannedFood {
  return {
    sourceId,
    name,
    category: null,
    brand: null,
    nutrients: [{ code: nutrientCode, amountPer100g }],
    portions: [],
  };
}
