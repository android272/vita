import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { NutritionIngestionError } from '../src/nutrition/nutrition-ingestion.error.js';
import { NutritionIngestionService } from '../src/nutrition/nutrition-ingestion.service.js';
import { usdaWriteChunkSize } from '../src/nutrition/nutrition-write.js';
import {
  usdaFixtureBadAmount,
  usdaFixtureFiles,
  usdaFixtureManyFoods,
  usdaFixtureMissingDescription,
} from '../src/nutrition/usda-fixture.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the nutrition ingestion database tests.',
  );
}

const SOURCE_IDS = [
  '321358',
  '167512',
  '555001',
  '777001',
  '9000999',
  '9000101',
  '9000102',
  '9000957',
] as const;

const NUTRIENT_CODES = [
  '203',
  '205',
  '208',
  '957',
  '958',
  'calories',
  'protein',
  'total_carbohydrates',
  'retinol',
  'beta_carotene',
  'vitamin_a_rae',
] as const;

const DATASET = 'FoodData Central fixture 2025-12';
const BATCH_DATASET = 'FoodData Central fixture batched writes';
const BATCH_FOOD_COUNT = usdaWriteChunkSize(12) + 1;
const LOADING_DATASET = 'FoodData Central fixture loading';
const FAILED_LOAD_DATASET = 'FoodData Central fixture failed staging batch';

describe('nutrition staging and USDA translation', () => {
  let prisma: PrismaService;
  let ingestion: NutritionIngestionService;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    ingestion = new NutritionIngestionService(prisma);
    await removeFixtureRows(prisma);
  });

  afterAll(async () => {
    if (prisma !== undefined) {
      await removeFixtureRows(prisma);
      await prisma.$disconnect();
    }
  });

  it('loads a USDA fixture into staging in USDA shape and records the dataset version', async () => {
    const imported = await ingestion.loadUsdaStaging({
      datasetVersion: `  ${DATASET}  `,
      files: usdaFixtureFiles(),
    });
    expect(imported).toMatchObject({
      source: 'USDA_FDC',
      datasetVersion: DATASET,
      translationStatus: 'LOADED',
      translatedAt: null,
      errorMessage: null,
    });
    expect(imported.loadedAt).toBeInstanceOf(Date);

    const food = await prisma.usdaFood.findUniqueOrThrow({
      where: {
        importId_fdcId: { importId: imported.id, fdcId: '321358' },
      },
    });
    expect(food).toMatchObject({
      fdcId: '321358',
      dataType: 'foundation_food',
      description: 'Hummus, commercial',
      foodCategoryId: '16',
      publicationDate: '2019-04-01',
      marketCountry: 'US',
      tradeChannel: null,
      microbeData: null,
    });
    expect(food).not.toHaveProperty('name');
    expect(food).not.toHaveProperty('householdId');

    const stored = await prisma.nutritionImport.findUniqueOrThrow({
      where: { id: imported.id },
      include: {
        usdaFoods: true,
        usdaNutrients: true,
        usdaFoodPortions: true,
        usdaBrandedFoods: true,
      },
    });
    expect(stored.usdaFoods).toHaveLength(4);
    expect(stored.usdaNutrients.map((row) => row.unitName).sort()).toEqual([
      'G',
      'G',
      'KCAL',
    ]);
    expect(stored.usdaBrandedFoods[0]?.materialCode).toBe('M-9');
    expect(stored).not.toHaveProperty('householdId');
  });

  it('translates staging into foods, nutrients, and portions, and a second run does not duplicate them', async () => {
    const imported = await prisma.nutritionImport.findFirstOrThrow({
      where: { datasetVersion: DATASET, source: 'USDA_FDC' },
    });
    const first = await ingestion.translateUsdaImport(imported.id);
    expect(first.import.translationStatus).toBe('SUCCEEDED');
    expect(first.import.errorMessage).toBeNull();
    expect(first.foodCount).toBe(2);
    expect(first.nutrientCount).toBe(2);
    expect(first.portionCount).toBe(3);

    const hummus = await prisma.food.findUniqueOrThrow({
      where: {
        source_sourceId: { source: 'USDA_FDC', sourceId: '321358' },
      },
      include: {
        nutrients: { include: { nutrient: true } },
        portions: { orderBy: { position: 'asc' } },
      },
    });
    expect(hummus).toMatchObject({
      source: 'USDA_FDC',
      sourceId: '321358',
      name: 'Hummus, commercial',
      category: 'Legumes and Legume Products',
      brand: null,
      householdId: null,
      deletedAt: null,
      createdById: null,
    });
    expect(
      hummus.nutrients
        .map((row) => ({
          code: row.nutrient.code,
          name: row.nutrient.name,
          unit: row.nutrient.unit,
          amount: row.amountPer100g.toString(),
        }))
        .sort((left, right) => left.code.localeCompare(right.code)),
    ).toEqual([
      { code: 'calories', name: 'Calories', unit: 'kcal', amount: '166' },
      { code: 'protein', name: 'Protein', unit: 'g', amount: '7.9' },
    ]);
    expect(
      hummus.portions.map((portion) => ({
        position: portion.position,
        description: portion.description,
        gramWeight: portion.gramWeight.toString(),
        volumeAmount: portion.volumeAmount?.toString() ?? null,
        volumeUnit: portion.volumeUnit,
      })),
    ).toEqual([
      {
        position: 0,
        description: '2 tablespoon',
        gramWeight: '33.9',
        volumeAmount: '2',
        volumeUnit: 'tbsp',
      },
      {
        position: 1,
        description: '1 cup',
        gramWeight: '246',
        volumeAmount: '1',
        volumeUnit: 'cup',
      },
    ]);

    const milk = await prisma.food.findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '167512' } },
      include: { portions: true },
    });
    expect(milk.householdId).toBeNull();
    expect(milk.portions[0]).toMatchObject({
      description: '1 cup',
      volumeAmount: null,
      volumeUnit: null,
    });
    expect(milk.portions[0]?.gramWeight.toString()).toBe('244');

    const hidden = await prisma.food.findMany({
      where: { source: 'USDA_FDC', sourceId: { in: ['555001', '777001'] } },
    });
    expect(hidden).toEqual([]);

    const second = await ingestion.translateUsdaImport(imported.id);
    expect(second.foodCount).toBe(2);
    const again = await prisma.food.findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '321358' } },
      include: { nutrients: true, portions: true },
    });
    expect(again.id).toBe(hummus.id);
    expect(again.nutrients).toHaveLength(2);
    expect(again.portions).toHaveLength(2);
    const catalogCount = await prisma.food.count({
      where: { source: 'USDA_FDC', sourceId: { in: ['321358', '167512'] } },
    });
    expect(catalogCount).toBe(2);
    const nutrientCount = await prisma.nutrient.count({
      where: { code: { in: ['calories', 'protein'] } },
    });
    expect(nutrientCount).toBe(2);
    const leftoverUsdaCodes = await prisma.nutrient.count({
      where: { code: { in: ['203', '208', '957', '958'] } },
    });
    expect(leftoverUsdaCodes).toBe(0);

    await prisma.usdaFood.update({
      where: { importId_fdcId: { importId: imported.id, fdcId: '321358' } },
      data: { description: 'Hummus, revised' },
    });
    await ingestion.translateUsdaImport(imported.id);
    const revised = await prisma.food.findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '321358' } },
      include: { portions: true },
    });
    expect(revised.id).toBe(hummus.id);
    expect(revised.name).toBe('Hummus, revised');
    expect(revised.portions).toHaveLength(2);

    await ingestion.translateUsdaImport(imported.id, { includeBranded: true });
    const branded = await prisma.food.findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '555001' } },
    });
    expect(branded).toMatchObject({
      source: 'USDA_FDC',
      sourceId: '555001',
      name: 'BANANA CHIPS',
      brand: 'Nice Bananas',
      category: 'Legumes and Legume Products',
      householdId: null,
    });
    const sample = await prisma.food.findUnique({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '777001' } },
    });
    expect(sample).toBeNull();
    const foundationStillOne = await prisma.food.count({
      where: { source: 'USDA_FDC', sourceId: '321358' },
    });
    expect(foundationStillOne).toBe(1);
  });

  it('rejects a missing required column and writes no food or staging rows', async () => {
    const beforeFoods = await prisma.food.count({
      where: { sourceId: '9000999' },
    });
    const beforeImports = await prisma.nutritionImport.count({
      where: { datasetVersion: 'missing description fixture' },
    });
    await expect(
      ingestion.loadUsdaStaging({
        datasetVersion: 'missing description fixture',
        files: usdaFixtureMissingDescription(),
      }),
    ).rejects.toThrow(NutritionIngestionError);
    await expect(
      ingestion.loadUsdaStaging({
        datasetVersion: 'missing description fixture',
        files: usdaFixtureMissingDescription(),
      }),
    ).rejects.toThrow(
      'USDA food.csv is missing required column "description".',
    );
    expect(await prisma.food.count({ where: { sourceId: '9000999' } })).toBe(
      beforeFoods,
    );
    expect(await prisma.usdaFood.count({ where: { fdcId: '9000999' } })).toBe(
      0,
    );
    expect(
      await prisma.nutritionImport.count({
        where: { datasetVersion: 'missing description fixture' },
      }),
    ).toBe(beforeImports);
  });

  it('rejects a bad amount, records the failure, and writes neither food', async () => {
    const kept = await prisma.food.findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '167512' } },
    });
    const imported = await ingestion.loadUsdaStaging({
      datasetVersion: 'bad amount fixture',
      files: usdaFixtureBadAmount(),
    });
    await expect(ingestion.translateUsdaImport(imported.id)).rejects.toThrow(
      /9000102 nutrient 208 amount/,
    );
    const failed = await prisma.nutritionImport.findUniqueOrThrow({
      where: { id: imported.id },
    });
    expect(failed.translationStatus).toBe('FAILED');
    expect(failed.errorMessage).toMatch(/9000102 nutrient 208 amount/);
    expect(failed.errorDetails).toMatch(/nope/);
    const partial = await prisma.food.findMany({
      where: { sourceId: { in: ['9000101', '9000102'] } },
    });
    expect(partial).toEqual([]);
    const stillThere = await prisma.food.findUniqueOrThrow({
      where: { id: kept.id },
    });
    expect(stillThere.name).toBe('Milk, whole, 3.25% milkfat');
  });

  it('re-import updates nutrient metadata and unifies Atwater calories without duplicating rows', async () => {
    await prisma.nutrient.create({
      data: {
        code: '957',
        name: 'Energy (Atwater General Factors)',
        unit: 'KCAL',
      },
    });
    const files = usdaFixtureFiles();
    files['food.csv'] = [
      'fdc_id,data_type,description,food_category_id,publication_date',
      '9000957,foundation_food,"Atwater food",16,2019-04-01',
    ].join('\n');
    files['nutrient.csv'] = [
      'id,name,unit_name,nutrient_nbr,rank',
      '2047,Energy (Atwater General Factors),KCAL,957,280',
      '1105,Retinol,UG,319,7430',
      '1107,"Carotene, beta",UG,321,7440',
    ].join('\n');
    files['food_nutrient.csv'] = [
      'id,fdc_id,nutrient_id,amount,data_points,derivation_id,min,max,median,footnote,min_year_acquired',
      '301,9000957,2047,50,1,1,,,,,',
      '302,9000957,1105,12,1,1,,,,,',
      '303,9000957,1107,34,1,1,,,,,',
    ].join('\n');
    files['food_portion.csv'] = [
      'id,fdc_id,seq_num,amount,measure_unit_id,portion_description,modifier,gram_weight,data_points,footnote,min_year_acquired',
    ].join('\n');
    delete files['branded_food.csv'];
    const imported = await ingestion.loadUsdaStaging({
      datasetVersion: 'nutrient canonical fixture',
      files,
    });
    const first = await ingestion.translateUsdaImport(imported.id);
    expect(first.import.translationStatus).toBe('SUCCEEDED');
    const calories = await prisma.nutrient.findUniqueOrThrow({
      where: { code: 'calories' },
    });
    expect(calories).toMatchObject({
      name: 'Calories',
      unit: 'kcal',
      displayTier: 'core',
      displayOrder: 10,
    });
    expect(
      await prisma.nutrient.findUnique({ where: { code: '957' } }),
    ).toBeNull();
    const food = await prisma.food.findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '9000957' } },
      include: { nutrients: { include: { nutrient: true } } },
    });
    expect(
      food.nutrients
        .map((row) => ({
          code: row.nutrient.code,
          amount: row.amountPer100g.toString(),
          parentCode: row.nutrient.parentCode,
        }))
        .sort((left, right) => left.code.localeCompare(right.code)),
    ).toEqual([
      { code: 'beta_carotene', amount: '34', parentCode: 'vitamin_a_rae' },
      { code: 'calories', amount: '50', parentCode: null },
      { code: 'retinol', amount: '12', parentCode: 'vitamin_a_rae' },
    ]);

    await prisma.usdaNutrient.updateMany({
      where: { importId: imported.id, nutrientNbr: '957' },
      data: { nutrientNbr: '208', name: 'Energy', usdaId: '1008' },
    });
    await prisma.usdaFoodNutrient.updateMany({
      where: { importId: imported.id, nutrientId: '2047' },
      data: { nutrientId: '1008', amount: '166' },
    });
    const second = await ingestion.translateUsdaImport(imported.id);
    expect(second.import.translationStatus).toBe('SUCCEEDED');
    const again = await prisma.food.findUniqueOrThrow({
      where: { id: food.id },
      include: { nutrients: { include: { nutrient: true } } },
    });
    expect(again.nutrients).toHaveLength(3);
    expect(
      again.nutrients
        .find((row) => row.nutrient.code === 'calories')
        ?.amountPer100g.toString(),
    ).toBe('166');
    expect(
      await prisma.nutrient.count({
        where: {
          code: {
            in: ['calories', 'retinol', 'beta_carotene', 'vitamin_a_rae'],
          },
        },
      }),
    ).toBe(4);
    expect(
      await prisma.nutrient.count({
        where: { code: { in: ['208', '957', '958'] } },
      }),
    ).toBe(0);
  });

  it('loads and translates more rows than one write batch, then re-imports without duplicating foods', async () => {
    const files = usdaFixtureManyFoods(BATCH_FOOD_COUNT);
    const imported = await ingestion.loadUsdaStaging({
      datasetVersion: BATCH_DATASET,
      files,
    });
    expect(imported.translationStatus).toBe('LOADED');
    expect(
      await prisma.usdaFoodNutrient.count({ where: { importId: imported.id } }),
    ).toBe(BATCH_FOOD_COUNT);

    const first = await ingestion.translateUsdaImport(imported.id);
    expect(first.foodCount).toBe(BATCH_FOOD_COUNT);
    const firstId = '9100001';
    const lastId = String(9_100_001 + BATCH_FOOD_COUNT - 1);
    const firstFood = await prisma.food.findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: firstId } },
    });
    const lastFood = await prisma.food.findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: lastId } },
    });

    await prisma.usdaFood.update({
      where: { importId_fdcId: { importId: imported.id, fdcId: firstId } },
      data: { description: 'Batch food revised' },
    });
    const second = await ingestion.translateUsdaImport(imported.id);
    expect(second.foodCount).toBe(BATCH_FOOD_COUNT);
    const revised = await prisma.food.findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: firstId } },
      include: { nutrients: true, portions: true },
    });
    expect(revised.id).toBe(firstFood.id);
    expect(revised.name).toBe('Batch food revised');
    expect(revised.nutrients).toHaveLength(1);
    expect(revised.portions).toHaveLength(1);
    const againLast = await prisma.food.findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: lastId } },
    });
    expect(againLast.id).toBe(lastFood.id);
    expect(
      await prisma.food.count({
        where: {
          source: 'USDA_FDC',
          sourceId: { gte: '9100001', lte: lastId },
        },
      }),
    ).toBe(BATCH_FOOD_COUNT);
  });

  it('refuses to translate an import whose staging load has not finished', async () => {
    const loading = await prisma.nutritionImport.create({
      data: {
        source: 'USDA_FDC',
        datasetVersion: LOADING_DATASET,
        loadedAt: new Date(),
        translationStatus: 'LOADING',
      },
    });
    await prisma.usdaFood.create({
      data: {
        importId: loading.id,
        fdcId: '9200001',
        dataType: 'foundation_food',
        description: 'Partial staging food',
        foodCategoryId: '16',
        publicationDate: '2019-04-01',
      },
    });
    await expect(ingestion.translateUsdaImport(loading.id)).rejects.toThrow(
      /still loading staging and cannot be translated/,
    );
    const stored = await prisma.nutritionImport.findUniqueOrThrow({
      where: { id: loading.id },
    });
    expect(stored.translationStatus).toBe('LOADING');
    expect(
      await prisma.food.findUnique({
        where: { source_sourceId: { source: 'USDA_FDC', sourceId: '9200001' } },
      }),
    ).toBeNull();
  });

  it('deletes a staging load that fails after the first batch', async () => {
    const files = usdaFixtureManyFoods(BATCH_FOOD_COUNT);
    const original = prisma.usdaFoodNutrient.createMany.bind(
      prisma.usdaFoodNutrient,
    );
    let calls = 0;
    prisma.usdaFoodNutrient.createMany = (async (args) => {
      calls += 1;
      if (calls > 1) {
        throw new Error('simulated staging batch failure');
      }
      return original(args);
    }) as typeof prisma.usdaFoodNutrient.createMany;
    try {
      await expect(
        ingestion.loadUsdaStaging({
          datasetVersion: FAILED_LOAD_DATASET,
          files,
        }),
      ).rejects.toThrow(/simulated staging batch failure/);
    } finally {
      prisma.usdaFoodNutrient.createMany = original;
    }
    expect(calls).toBeGreaterThan(1);
    expect(
      await prisma.nutritionImport.count({
        where: { datasetVersion: FAILED_LOAD_DATASET },
      }),
    ).toBe(0);
    expect(
      await prisma.usdaFood.count({
        where: { import: { datasetVersion: FAILED_LOAD_DATASET } },
      }),
    ).toBe(0);
  });
});

async function removeFixtureRows(prisma: PrismaService): Promise<void> {
  await prisma.food.deleteMany({
    where: {
      source: 'USDA_FDC',
      OR: [
        { sourceId: { in: [...SOURCE_IDS] } },
        { sourceId: { gte: '9100001', lte: '9299999' } },
      ],
    },
  });
  await prisma.nutrient.deleteMany({
    where: { code: { in: [...NUTRIENT_CODES] } },
  });
  await prisma.nutritionImport.deleteMany({
    where: {
      OR: [
        { datasetVersion: { startsWith: 'FoodData Central fixture' } },
        { datasetVersion: { endsWith: 'fixture' } },
      ],
    },
  });
}
