import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createNutritionImportCore } from '../src/nutrition/create-nutrition-import-core.js';
import { NutritionImportCoreService } from '../src/nutrition/pipeline/nutrition-import-core.service.js';
import { withNutritionImportRunLock } from '../src/nutrition/pipeline/nutrition-import-lock.js';
import { UsdaBulkImportService } from '../src/nutrition/usda-bulk-import.service.js';
import { NutritionIngestionService } from '../src/nutrition/nutrition-ingestion.service.js';
import {
  NutritionTestAdapter,
  TEST_ADAPTER_SOURCE,
  dropTestStagingTable,
  ensureTestStagingTable,
  testStagingCount,
} from './nutrition-test-adapter.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the nutrition import core tests.',
  );
}

const USDA_SAMPLE = join(process.cwd(), 'src/nutrition/fixtures/usda-sample');

describe('shared nutrition import core', () => {
  let prisma: PrismaService;
  let core: NutritionImportCoreService;
  let usda: UsdaBulkImportService;
  const temps: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    await ensureTestStagingTable(prisma);
    core = createNutritionImportCore(prisma, [new NutritionTestAdapter()]);
    usda = new UsdaBulkImportService(
      prisma,
      new NutritionIngestionService(prisma),
    );
    await removeRows(prisma);
  });

  afterAll(async () => {
    if (prisma !== undefined) {
      await removeRows(prisma);
      await dropTestStagingTable(prisma);
      await prisma.$disconnect();
    }
    await Promise.all(
      temps.map((path) => rm(path, { recursive: true, force: true })),
    );
  });

  it('imports a test-only adapter through the core and keeps food ids on re-import', async () => {
    const directory = await writeFoods(temps, [
      { sourceId: 'cnf-apple', name: 'Test apple', amount: '0.300000' },
    ]);
    const first = await core.importFromPath({
      source: TEST_ADAPTER_SOURCE,
      path: directory,
      datasetVersion: 'Test CNF fixture success',
      keepStaging: false,
    });
    expect(first.datasets).toHaveLength(1);
    expect(first.datasets[0]).toMatchObject({
      foodCount: 1,
      nutrientCount: 1,
      portionCount: 1,
      keepStaging: false,
    });
    const food = await prisma.food.findUniqueOrThrow({
      where: {
        source_sourceId: {
          source: TEST_ADAPTER_SOURCE,
          sourceId: 'cnf-apple',
        },
      },
    });
    expect(food.name).toBe('Test apple');
    const importId = first.datasets[0]?.importId ?? '';
    expect(await testStagingCount(prisma, importId)).toBe(0);

    const second = await core.importFromPath({
      source: TEST_ADAPTER_SOURCE,
      path: directory,
      datasetVersion: 'Test CNF fixture success',
      keepStaging: false,
    });
    const again = await prisma.food.findUniqueOrThrow({
      where: {
        source_sourceId: {
          source: TEST_ADAPTER_SOURCE,
          sourceId: 'cnf-apple',
        },
      },
    });
    expect(again.id).toBe(food.id);
    expect(second.datasets[0]?.importId).not.toBe(importId);
  });

  it('keeps a failed test-adapter load as FAILED and writes nothing to the catalog', async () => {
    const directory = await writeFoods(temps, [
      {
        sourceId: 'cnf-fail-load',
        name: 'Fail load',
        amount: '1.000000',
        failLoad: true,
      },
    ]);
    await expect(
      core.importFromPath({
        source: TEST_ADAPTER_SOURCE,
        path: directory,
        datasetVersion: 'Test CNF fixture failed load',
        keepStaging: false,
      }),
    ).rejects.toThrow(/staging load failed/);
    const failed = await prisma.nutritionImport.findFirstOrThrow({
      where: { datasetVersion: 'Test CNF fixture failed load' },
    });
    expect(failed.translationStatus).toBe('FAILED');
    expect(failed.report).not.toBeNull();
    expect(failed.stagingPurgedAt).toBeInstanceOf(Date);
    expect(
      await prisma.food.findUnique({
        where: {
          source_sourceId: {
            source: TEST_ADAPTER_SOURCE,
            sourceId: 'cnf-fail-load',
          },
        },
      }),
    ).toBeNull();
  });

  it('marks a failed translation, purges staging, and writes no catalog food', async () => {
    const directory = await writeFoods(temps, [
      {
        sourceId: 'cnf-fail-translate',
        name: 'Fail translate',
        amount: '1.000000',
        failTranslation: true,
      },
    ]);
    await expect(
      core.importFromPath({
        source: TEST_ADAPTER_SOURCE,
        path: directory,
        datasetVersion: 'Test CNF fixture failed translation',
        keepStaging: false,
      }),
    ).rejects.toThrow(/translation failed/);
    const failed = await prisma.nutritionImport.findFirstOrThrow({
      where: { datasetVersion: 'Test CNF fixture failed translation' },
    });
    expect(failed.translationStatus).toBe('FAILED');
    expect(failed.stagingPurgedAt).toBeInstanceOf(Date);
    expect(await testStagingCount(prisma, failed.id)).toBe(0);
    expect(
      await prisma.food.findUnique({
        where: {
          source_sourceId: {
            source: TEST_ADAPTER_SOURCE,
            sourceId: 'cnf-fail-translate',
          },
        },
      }),
    ).toBeNull();
  });

  it('keeps staging when asked and prune deletes those rows', async () => {
    const directory = await writeFoods(temps, [
      { sourceId: 'cnf-keep', name: 'Kept apple', amount: '0.400000' },
    ]);
    const result = await core.importFromPath({
      source: TEST_ADAPTER_SOURCE,
      path: directory,
      datasetVersion: 'Test CNF fixture keep staging',
      keepStaging: true,
    });
    const importId = result.datasets[0]?.importId ?? '';
    expect(result.datasets[0]?.stagingPurgedAt).toBeNull();
    expect(await testStagingCount(prisma, importId)).toBeGreaterThan(0);

    const pruned = await core.pruneStaging({
      importId,
      source: TEST_ADAPTER_SOURCE,
    });
    expect(pruned.purgedImportCount).toBe(1);
    expect(pruned.purgedRowCount).toBeGreaterThan(0);
    expect(await testStagingCount(prisma, importId)).toBe(0);
    const after = await prisma.nutritionImport.findUniqueOrThrow({
      where: { id: importId },
    });
    expect(after.translationStatus).toBe('SUCCEEDED');
    expect(
      await prisma.food.findUnique({
        where: {
          source_sourceId: {
            source: TEST_ADAPTER_SOURCE,
            sourceId: 'cnf-keep',
          },
        },
      }),
    ).not.toBeNull();
  });

  it('purges abandoned test-adapter loads at the start of the next import', async () => {
    const abandoned = await prisma.nutritionImport.create({
      data: {
        source: TEST_ADAPTER_SOURCE,
        datasetVersion: 'Test CNF fixture abandoned loading',
        loadedAt: new Date(),
        translationStatus: 'LOADING',
      },
    });
    await prisma.$executeRaw`
      INSERT INTO "NutritionTestStaging" ("importId", "sourceId", name, amount, "failTranslation")
      VALUES (${abandoned.id}::uuid, 'cnf-abandoned', 'Abandoned', '1.000000', false)
    `;
    const directory = await writeFoods(temps, [
      {
        sourceId: 'cnf-after-abandon',
        name: 'After abandon',
        amount: '0.500000',
      },
    ]);
    await core.importFromPath({
      source: TEST_ADAPTER_SOURCE,
      path: directory,
      datasetVersion: 'Test CNF fixture after abandon',
      keepStaging: false,
    });
    const after = await prisma.nutritionImport.findUniqueOrThrow({
      where: { id: abandoned.id },
    });
    expect(after.translationStatus).toBe('FAILED');
    expect(after.stagingPurgedAt).toBeInstanceOf(Date);
    expect(await testStagingCount(prisma, abandoned.id)).toBe(0);
  });

  it('does not let one source prune or import delete another source staging or foods', async () => {
    const usdaKeep = await usda.importFromPath({
      path: USDA_SAMPLE,
      datasetVersion: 'FoodData Central fixture isolation',
      includeBranded: false,
      keepStaging: true,
      requireImportRoot: false,
    });
    const usdaImportId = usdaKeep.datasets[0]?.importId ?? '';
    const usdaFood = await prisma.food.findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '321358' } },
    });
    const usdaStaging = await prisma.usdaFood.count({
      where: { importId: usdaImportId },
    });
    expect(usdaStaging).toBeGreaterThan(0);

    const directory = await writeFoods(temps, [
      { sourceId: 'cnf-isolate', name: 'Isolated apple', amount: '0.600000' },
    ]);
    const cnf = await core.importFromPath({
      source: TEST_ADAPTER_SOURCE,
      path: directory,
      datasetVersion: 'Test CNF fixture isolation',
      keepStaging: true,
    });
    const cnfImportId = cnf.datasets[0]?.importId ?? '';
    expect(await testStagingCount(prisma, cnfImportId)).toBeGreaterThan(0);

    await usda.pruneStaging();
    expect(await testStagingCount(prisma, cnfImportId)).toBeGreaterThan(0);
    expect(
      await prisma.food.findUnique({
        where: {
          source_sourceId: {
            source: TEST_ADAPTER_SOURCE,
            sourceId: 'cnf-isolate',
          },
        },
      }),
    ).not.toBeNull();

    const usdaKeepAgain = await usda.importFromPath({
      path: USDA_SAMPLE,
      datasetVersion: 'FoodData Central fixture isolation keep',
      includeBranded: false,
      keepStaging: true,
      requireImportRoot: false,
    });
    const usdaKeepAgainId = usdaKeepAgain.datasets[0]?.importId ?? '';
    const usdaKeepAgainCount = await prisma.usdaFood.count({
      where: { importId: usdaKeepAgainId },
    });
    expect(usdaKeepAgainCount).toBeGreaterThan(0);

    await core.pruneStaging({ source: TEST_ADAPTER_SOURCE });
    expect(await testStagingCount(prisma, cnfImportId)).toBe(0);
    expect(
      await prisma.usdaFood.count({ where: { importId: usdaKeepAgainId } }),
    ).toBe(usdaKeepAgainCount);
    const usdaAfter = await prisma.food.findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '321358' } },
    });
    expect(usdaAfter.id).toBe(usdaFood.id);

    await usda.pruneStaging(usdaKeepAgainId);
  });

  it('refuses a second import while another source holds the run lock', async () => {
    const directory = await writeFoods(temps, [
      { sourceId: 'cnf-busy', name: 'Busy apple', amount: '0.700000' },
    ]);
    await withNutritionImportRunLock(async () => {
      await expect(
        core.importFromPath({
          source: TEST_ADAPTER_SOURCE,
          path: directory,
          datasetVersion: 'Test CNF fixture busy',
          keepStaging: false,
        }),
      ).rejects.toThrow(/already running/);
      await expect(
        usda.importFromPath({
          path: USDA_SAMPLE,
          datasetVersion: 'FoodData Central fixture busy',
          includeBranded: false,
          keepStaging: false,
          requireImportRoot: false,
        }),
      ).rejects.toThrow(/already running/);
    });
  });
});

async function writeFoods(
  temps: string[],
  foods: Array<{
    sourceId: string;
    name: string;
    amount: string;
    failLoad?: boolean;
    failTranslation?: boolean;
  }>,
): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'cnf-test-'));
  temps.push(directory);
  await writeFile(join(directory, 'foods.json'), JSON.stringify({ foods }));
  return directory;
}

async function removeRows(prisma: PrismaService): Promise<void> {
  await prisma.food.deleteMany({
    where: {
      OR: [
        { source: TEST_ADAPTER_SOURCE },
        {
          source: 'USDA_FDC',
          sourceId: { in: ['321358', '167512', '555001'] },
        },
      ],
    },
  });
  await prisma.nutritionImport.deleteMany({
    where: {
      OR: [
        { datasetVersion: { startsWith: 'Test CNF fixture' } },
        {
          datasetVersion: { startsWith: 'FoodData Central fixture isolation' },
        },
        { datasetVersion: { startsWith: 'FoodData Central fixture busy' } },
      ],
    },
  });
}
