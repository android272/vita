import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { NutritionIngestionError } from '../src/nutrition/nutrition-ingestion.error.js';
import { NutritionIngestionService } from '../src/nutrition/nutrition-ingestion.service.js';
import {
  USDA_CATALOG_FOOD_GROUP,
  usdaWriteChunkSize,
} from '../src/nutrition/nutrition-write.js';
import {
  usdaFixtureBadAmount,
  usdaFixtureFiles,
  usdaFixtureManyFoods,
  usdaFixtureMissingDescription,
} from '../src/nutrition/usda-fixture.js';
import { catalogFoods, deleteCatalogFoods } from './catalog-food.js';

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
const GROUP_DATASET = 'FoodData Central fixture catalog groups';
const GROUP_FOOD_COUNT = USDA_CATALOG_FOOD_GROUP + 1;
const FAILED_GROUP_DATASET = 'FoodData Central fixture failed catalog group';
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

    const stored = await prisma.referenceImport.findUniqueOrThrow({
      where: { id: imported.id },
    });
    const usdaFoods = await prisma.usdaFood.findMany({
      where: { importId: imported.id },
    });
    const usdaNutrients = await prisma.usdaNutrient.findMany({
      where: { importId: imported.id },
    });
    const usdaBrandedFoods = await prisma.usdaBrandedFood.findMany({
      where: { importId: imported.id },
    });
    expect(usdaFoods).toHaveLength(4);
    expect(usdaNutrients.map((row) => row.unitName).sort()).toEqual([
      'G',
      'G',
      'KCAL',
    ]);
    expect(usdaBrandedFoods[0]?.materialCode).toBe('M-9');
    expect(stored).not.toHaveProperty('householdId');
  });

  it('translates staging into foods, nutrients, and portions, and a second run does not duplicate them', async () => {
    const imported = await prisma.referenceImport.findFirstOrThrow({
      where: { datasetVersion: DATASET, sourceCode: 'USDA_FDC' },
    });
    const first = await ingestion.translateUsdaImport(imported.id);
    expect(first.import.translationStatus).toBe('SUCCEEDED');
    expect(first.import.errorMessage).toBeNull();
    expect(first.foodCount).toBe(2);
    expect(first.nutrientCount).toBe(2);
    expect(first.portionCount).toBe(3);

    const hummus = await catalogFoods(prisma).findUniqueOrThrow({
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

    const milk = await catalogFoods(prisma).findUniqueOrThrow({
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

    const hidden = await catalogFoods(prisma).findMany({
      where: { source: 'USDA_FDC', sourceId: { in: ['555001', '777001'] } },
    });
    expect(hidden).toEqual([]);

    const second = await ingestion.translateUsdaImport(imported.id);
    expect(second.foodCount).toBe(2);
    const again = await catalogFoods(prisma).findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '321358' } },
      include: { nutrients: true, portions: true },
    });
    expect(again.id).toBe(hummus.id);
    expect(again.nutrients).toHaveLength(2);
    expect(again.portions).toHaveLength(2);
    const catalogCount = await catalogFoods(prisma).count({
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
    const revised = await catalogFoods(prisma).findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '321358' } },
      include: { portions: true },
    });
    expect(revised.id).toBe(hummus.id);
    expect(revised.name).toBe('Hummus, revised');
    expect(revised.portions).toHaveLength(2);

    await ingestion.translateUsdaImport(imported.id, { includeBranded: true });
    const branded = await catalogFoods(prisma).findUniqueOrThrow({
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
    const sample = await catalogFoods(prisma).findUnique({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '777001' } },
    });
    expect(sample).toBeNull();
    const foundationStillOne = await catalogFoods(prisma).count({
      where: { source: 'USDA_FDC', sourceId: '321358' },
    });
    expect(foundationStillOne).toBe(1);
  });

  it('rejects a missing required column and writes no food or staging rows', async () => {
    const beforeFoods = await catalogFoods(prisma).count({
      where: { sourceId: '9000999' },
    });
    const beforeImports = await prisma.referenceImport.count({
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
    expect(
      await catalogFoods(prisma).count({ where: { sourceId: '9000999' } }),
    ).toBe(beforeFoods);
    expect(await prisma.usdaFood.count({ where: { fdcId: '9000999' } })).toBe(
      0,
    );
    expect(
      await prisma.referenceImport.count({
        where: { datasetVersion: 'missing description fixture' },
      }),
    ).toBe(beforeImports);
  });

  it('rejects a bad amount, records the failure, and writes neither food', async () => {
    const kept = await catalogFoods(prisma).findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '167512' } },
    });
    const imported = await ingestion.loadUsdaStaging({
      datasetVersion: 'bad amount fixture',
      files: usdaFixtureBadAmount(),
    });
    await expect(ingestion.translateUsdaImport(imported.id)).rejects.toThrow(
      /9000102 nutrient 208 amount/,
    );
    const failed = await prisma.referenceImport.findUniqueOrThrow({
      where: { id: imported.id },
    });
    expect(failed.translationStatus).toBe('FAILED');
    expect(failed.errorMessage).toMatch(/9000102 nutrient 208 amount/);
    expect(failed.errorDetails).toMatch(/nope/);
    const partial = await catalogFoods(prisma).findMany({
      where: { sourceId: { in: ['9000101', '9000102'] } },
    });
    expect(partial).toEqual([]);
    const stillThere = await catalogFoods(prisma).findUniqueOrThrow({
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
    const food = await catalogFoods(prisma).findUniqueOrThrow({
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
    const again = await catalogFoods(prisma).findUniqueOrThrow({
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

  it('writes foods across catalog groups, then re-imports without duplicating foods', async () => {
    const files = usdaFixtureManyFoods(GROUP_FOOD_COUNT);
    const imported = await ingestion.loadUsdaStaging({
      datasetVersion: GROUP_DATASET,
      files,
    });
    const first = await ingestion.translateUsdaImport(imported.id);
    expect(first.import.translationStatus).toBe('SUCCEEDED');
    expect(first.foodCount).toBe(GROUP_FOOD_COUNT);

    const firstId = '9100001';
    const groupBoundaryId = String(9_100_001 + USDA_CATALOG_FOOD_GROUP - 1);
    const lastId = String(9_100_001 + GROUP_FOOD_COUNT - 1);
    const firstFood = await catalogFood(prisma, firstId);
    const boundaryFood = await catalogFood(prisma, groupBoundaryId);
    const lastFood = await catalogFood(prisma, lastId);
    expect(firstFood.nutrients).toHaveLength(1);
    expect(firstFood.portions).toHaveLength(1);
    expect(boundaryFood.nutrients).toHaveLength(1);
    expect(boundaryFood.portions).toHaveLength(1);
    expect(lastFood.nutrients).toHaveLength(1);
    expect(lastFood.portions).toHaveLength(1);

    await prisma.usdaFood.update({
      where: { importId_fdcId: { importId: imported.id, fdcId: lastId } },
      data: { description: 'Later group food revised' },
    });
    await prisma.usdaFoodNutrient.updateMany({
      where: { importId: imported.id, fdcId: lastId },
      data: { amount: '222' },
    });
    const second = await ingestion.translateUsdaImport(imported.id);
    expect(second.foodCount).toBe(GROUP_FOOD_COUNT);
    const revised = await catalogFood(prisma, lastId);
    expect(revised.id).toBe(lastFood.id);
    expect(revised.name).toBe('Later group food revised');
    expect(revised.nutrients).toHaveLength(1);
    expect(revised.nutrients[0]?.amountPer100g.toString()).toBe('222');
    expect(revised.portions).toHaveLength(1);
    expect((await catalogFood(prisma, firstId)).id).toBe(firstFood.id);
    expect(
      await catalogFoods(prisma).count({
        where: {
          source: 'USDA_FDC',
          sourceId: { gte: '9100001', lte: lastId },
        },
      }),
    ).toBe(GROUP_FOOD_COUNT);
  });

  it('rolls back a failed catalog group, keeps earlier groups, and retries without duplicates', async () => {
    const lastId = String(9_100_001 + GROUP_FOOD_COUNT - 1);
    await deleteCatalogFoods(prisma, {
      where: {
        source: 'USDA_FDC',
        sourceId: { gte: '9100001', lte: lastId },
      },
    });
    const files = usdaFixtureManyFoods(GROUP_FOOD_COUNT);
    const imported = await ingestion.loadUsdaStaging({
      datasetVersion: FAILED_GROUP_DATASET,
      files,
    });
    const keptId = '9100001';
    const transactions = await failOnCatalogFoodGroup(prisma, 2, async () => {
      await expect(ingestion.translateUsdaImport(imported.id)).rejects.toThrow(
        /simulated catalog group failure/,
      );
    });
    expect(transactions).toBeGreaterThan(2);

    const failed = await prisma.referenceImport.findUniqueOrThrow({
      where: { id: imported.id },
    });
    expect(failed.translationStatus).toBe('FAILED');
    expect(failed.errorMessage).toMatch(/simulated catalog group failure/);
    const kept = await catalogFood(prisma, keptId);
    expect(kept.nutrients).toHaveLength(1);
    expect(kept.portions).toHaveLength(1);
    expect(
      await catalogFoods(prisma).findUnique({
        where: { source_sourceId: { source: 'USDA_FDC', sourceId: lastId } },
      }),
    ).toBeNull();
    expect(
      await catalogFoods(prisma).count({
        where: {
          source: 'USDA_FDC',
          sourceId: { gte: '9100001', lte: lastId },
        },
      }),
    ).toBe(USDA_CATALOG_FOOD_GROUP);

    const retried = await ingestion.translateUsdaImport(imported.id);
    expect(retried.import.translationStatus).toBe('SUCCEEDED');
    expect(retried.foodCount).toBe(GROUP_FOOD_COUNT);
    const again = await catalogFood(prisma, keptId);
    expect(again.id).toBe(kept.id);
    expect(again.nutrients).toHaveLength(1);
    expect(again.portions).toHaveLength(1);
    const finished = await catalogFood(prisma, lastId);
    expect(finished.nutrients).toHaveLength(1);
    expect(finished.portions).toHaveLength(1);
    expect(
      await catalogFoods(prisma).count({
        where: {
          source: 'USDA_FDC',
          sourceId: { gte: '9100001', lte: lastId },
        },
      }),
    ).toBe(GROUP_FOOD_COUNT);
    expect(
      await prisma.foodNutrient.count({
        where: {
          suppliedSourceCode: 'USDA_FDC',
          profile: {
            entity: {
              sourceRecords: {
                some: {
                  sourceCode: 'USDA_FDC',
                  sourceRecordId: { gte: '9100001', lte: lastId },
                },
              },
            },
          },
        },
      }),
    ).toBe(GROUP_FOOD_COUNT);
    expect(
      await prisma.foodPortion.count({
        where: {
          suppliedSourceCode: 'USDA_FDC',
          profile: {
            entity: {
              sourceRecords: {
                some: {
                  sourceCode: 'USDA_FDC',
                  sourceRecordId: { gte: '9100001', lte: lastId },
                },
              },
            },
          },
        },
      }),
    ).toBe(GROUP_FOOD_COUNT);

    await prisma.usdaFood.update({
      where: { importId_fdcId: { importId: imported.id, fdcId: keptId } },
      data: { description: 'First group revised' },
    });
    await prisma.usdaFood.update({
      where: { importId_fdcId: { importId: imported.id, fdcId: lastId } },
      data: { description: 'Later group revised' },
    });
    await prisma.usdaFoodNutrient.updateMany({
      where: { importId: imported.id, fdcId: { in: [keptId, lastId] } },
      data: { amount: '333' },
    });
    const beforeLast = await catalogFood(prisma, lastId);
    await failOnCatalogFoodGroup(prisma, 2, async () => {
      await expect(ingestion.translateUsdaImport(imported.id)).rejects.toThrow(
        /simulated catalog group failure/,
      );
    });
    const revisedFirst = await catalogFood(prisma, keptId);
    expect(revisedFirst.id).toBe(kept.id);
    expect(revisedFirst.name).toBe('First group revised');
    expect(revisedFirst.nutrients[0]?.amountPer100g.toString()).toBe('333');
    expect(revisedFirst.portions).toHaveLength(1);
    const unchangedLast = await catalogFood(prisma, lastId);
    expect(unchangedLast.id).toBe(beforeLast.id);
    expect(unchangedLast.name).toBe(beforeLast.name);
    expect(unchangedLast.nutrients).toHaveLength(1);
    expect(unchangedLast.nutrients[0]?.amountPer100g.toString()).toBe(
      beforeLast.nutrients[0]?.amountPer100g.toString(),
    );
    expect(unchangedLast.portions).toHaveLength(1);

    const finishedRetry = await ingestion.translateUsdaImport(imported.id);
    expect(finishedRetry.import.translationStatus).toBe('SUCCEEDED');
    const finishedLast = await catalogFood(prisma, lastId);
    expect(finishedLast.id).toBe(beforeLast.id);
    expect(finishedLast.name).toBe('Later group revised');
    expect(finishedLast.nutrients[0]?.amountPer100g.toString()).toBe('333');
    expect(finishedLast.portions).toHaveLength(1);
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
    const firstFood = await catalogFoods(prisma).findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: firstId } },
    });
    const lastFood = await catalogFoods(prisma).findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: lastId } },
    });

    await prisma.usdaFood.update({
      where: { importId_fdcId: { importId: imported.id, fdcId: firstId } },
      data: { description: 'Batch food revised' },
    });
    const second = await ingestion.translateUsdaImport(imported.id);
    expect(second.foodCount).toBe(BATCH_FOOD_COUNT);
    const revised = await catalogFoods(prisma).findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: firstId } },
      include: { nutrients: true, portions: true },
    });
    expect(revised.id).toBe(firstFood.id);
    expect(revised.name).toBe('Batch food revised');
    expect(revised.nutrients).toHaveLength(1);
    expect(revised.portions).toHaveLength(1);
    const againLast = await catalogFoods(prisma).findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: lastId } },
    });
    expect(againLast.id).toBe(lastFood.id);
    expect(
      await catalogFoods(prisma).count({
        where: {
          source: 'USDA_FDC',
          sourceId: { gte: '9100001', lte: lastId },
        },
      }),
    ).toBe(BATCH_FOOD_COUNT);
  });

  it('refuses to translate an import whose staging load has not finished', async () => {
    const loading = await prisma.referenceImport.create({
      data: {
        sourceCode: 'USDA_FDC',
        domain: 'nutrition',
        transformationVersion: 'test-1',
        licenseSnapshot: {
          licenseName: null,
          licenseUrl: null,
          extraLicenseName: null,
          extraLicenseUrl: null,
          attributionText: 'test',
          redistributionPolicy: 'unknown',
        },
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
    const stored = await prisma.referenceImport.findUniqueOrThrow({
      where: { id: loading.id },
    });
    expect(stored.translationStatus).toBe('LOADING');
    expect(
      await catalogFoods(prisma).findUnique({
        where: { source_sourceId: { source: 'USDA_FDC', sourceId: '9200001' } },
      }),
    ).toBeNull();
  });

  it('keeps a failed staging load as FAILED and purges its staging', async () => {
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
    const failed = await prisma.referenceImport.findFirstOrThrow({
      where: { datasetVersion: FAILED_LOAD_DATASET },
    });
    expect(failed.translationStatus).toBe('FAILED');
    expect(failed.stagingPurgedAt).toBeInstanceOf(Date);
    expect(failed.report).not.toBeNull();
    expect(
      await prisma.usdaFood.count({
        where: { importId: failed.id },
      }),
    ).toBe(0);
  });
});

async function removeFixtureRows(prisma: PrismaService): Promise<void> {
  await deleteCatalogFoods(prisma, {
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
  await prisma.referenceImport.deleteMany({
    where: {
      OR: [
        { datasetVersion: { startsWith: 'FoodData Central fixture' } },
        { datasetVersion: { endsWith: 'fixture' } },
      ],
    },
  });
}

async function failOnCatalogFoodGroup(
  prisma: PrismaService,
  foodGroup: number,
  run: () => Promise<void>,
): Promise<number> {
  const original = prisma.$transaction.bind(prisma);
  let transactions = 0;
  prisma.$transaction = ((
    arg: unknown,
    options?: unknown,
  ): Promise<unknown> => {
    if (typeof arg !== 'function') {
      return original(arg as never, options as never);
    }
    transactions += 1;
    const current = transactions;
    return original(async (tx) => {
      if (current === foodGroup + 1) {
        tx.foodNutrient.createMany = (async () => {
          throw new Error('simulated catalog group failure');
        }) as typeof tx.foodNutrient.createMany;
      }
      return (arg as (client: typeof tx) => Promise<unknown>)(tx);
    }, options as never);
  }) as typeof prisma.$transaction;
  try {
    await run();
  } finally {
    prisma.$transaction = original;
  }
  return transactions;
}

async function catalogFood(
  prisma: PrismaService,
  sourceId: string,
): Promise<{
  id: string;
  name: string;
  nutrients: { amountPer100g: { toString(): string } }[];
  portions: unknown[];
}> {
  return catalogFoods(prisma).findUniqueOrThrow({
    where: { source_sourceId: { source: 'USDA_FDC', sourceId } },
    include: { nutrients: true, portions: true },
  });
}
