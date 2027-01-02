import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createNutritionImportCore } from '../src/nutrition/create-nutrition-import-core.js';
import { ReferenceImportCoreService } from '../src/reference-data/pipeline/reference-import-core.service.js';
import {
  withReferenceImportRunLock,
  withReferenceStagingLoadLock,
} from '../src/reference-data/pipeline/reference-import-lock.js';
import { UsdaBulkImportService } from '../src/nutrition/usda-bulk-import.service.js';
import { NutritionIngestionService } from '../src/nutrition/nutrition-ingestion.service.js';
import {
  NutritionTestAdapter,
  TEST_ADAPTER_SOURCE,
  dropTestStagingTable,
  ensureTestStagingTable,
  testStagingCount,
} from './nutrition-test-adapter.js';
import { catalogFoods, deleteCatalogFoods } from './catalog-food.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the nutrition import core tests.',
  );
}

const USDA_SAMPLE = join(process.cwd(), 'src/nutrition/fixtures/usda-sample');

describe('shared nutrition import core', () => {
  let prisma: PrismaService;
  let core: ReferenceImportCoreService;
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
      totalImportedCount: 1,
      entityCounts: {
        foods: 1,
        nutrientDefinitions: 1,
        portions: 1,
      },
      keepStaging: false,
    });
    const food = await catalogFoods(prisma).findUniqueOrThrow({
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
    const again = await catalogFoods(prisma).findUniqueOrThrow({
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
    const failed = await prisma.referenceImport.findFirstOrThrow({
      where: { datasetVersion: 'Test CNF fixture failed load' },
    });
    expect(failed.translationStatus).toBe('FAILED');
    expect(failed.report).not.toBeNull();
    expect(failed.stagingPurgedAt).toBeInstanceOf(Date);
    expect(
      await catalogFoods(prisma).findUnique({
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
    const failed = await prisma.referenceImport.findFirstOrThrow({
      where: { datasetVersion: 'Test CNF fixture failed translation' },
    });
    expect(failed.translationStatus).toBe('FAILED');
    expect(failed.stagingPurgedAt).toBeInstanceOf(Date);
    expect(await testStagingCount(prisma, failed.id)).toBe(0);
    expect(
      await catalogFoods(prisma).findUnique({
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
    const after = await prisma.referenceImport.findUniqueOrThrow({
      where: { id: importId },
    });
    expect(after.translationStatus).toBe('SUCCEEDED');
    expect(
      await catalogFoods(prisma).findUnique({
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
    const abandoned = await prisma.referenceImport.create({
      data: {
        sourceCode: TEST_ADAPTER_SOURCE,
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
    const after = await prisma.referenceImport.findUniqueOrThrow({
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
    const usdaFood = await catalogFoods(prisma).findUniqueOrThrow({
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
      await catalogFoods(prisma).findUnique({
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
    const usdaAfter = await catalogFoods(prisma).findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '321358' } },
    });
    expect(usdaAfter.id).toBe(usdaFood.id);

    await usda.pruneStaging(usdaKeepAgainId);
  });

  it('refuses a second import while another source holds the run lock', async () => {
    const directory = await writeFoods(temps, [
      { sourceId: 'cnf-busy', name: 'Busy apple', amount: '0.700000' },
    ]);
    await withReferenceImportRunLock(async () => {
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

  it('resumes a failed catalog write and matches an uninterrupted import', async () => {
    const foods = manyFoods(260);
    const directory = await writeFoods(temps, foods);
    const baselineDir = await writeFoods(temps, foods);
    const baseline = await core.importFromPath({
      source: TEST_ADAPTER_SOURCE,
      path: baselineDir,
      datasetVersion: 'Test CNF fixture resume baseline',
      keepStaging: false,
    });
    const baselineFoods = await catalogSnapshot(prisma);
    await deleteCatalogFoods(prisma, {
      where: {
        source: TEST_ADAPTER_SOURCE,
        sourceId: { startsWith: 'resume-' },
      },
    });

    let transactions = 0;
    const original = prisma.$transaction.bind(prisma);
    prisma.$transaction = (async (...args: Parameters<typeof original>) => {
      const result = await original(...args);
      transactions += 1;
      if (transactions === 2) {
        throw new Error('simulated catalog crash');
      }
      return result;
    }) as typeof prisma.$transaction;

    await expect(
      core.importFromPath({
        source: TEST_ADAPTER_SOURCE,
        path: directory,
        datasetVersion: 'Test CNF fixture resume catalog',
        keepStaging: false,
      }),
    ).rejects.toThrow(/simulated catalog crash/);
    prisma.$transaction = original;

    const failed = await prisma.referenceImport.findFirstOrThrow({
      where: { datasetVersion: 'Test CNF fixture resume catalog' },
    });
    expect(failed.translationStatus).toBe('FAILED');
    expect(failed.stagingPurgedAt).toBeInstanceOf(Date);
    expect(failed.checkpointOrdinal).toBeGreaterThan(0);
    const writtenAfterFail = await catalogFoods(prisma).count({
      where: {
        source: TEST_ADAPTER_SOURCE,
        sourceId: { startsWith: 'resume-' },
      },
    });
    expect(writtenAfterFail).toBeGreaterThan(0);
    expect(writtenAfterFail).toBeLessThan(260);
    const committed = await catalogFoods(prisma).findMany({
      where: {
        source: TEST_ADAPTER_SOURCE,
        sourceId: { startsWith: 'resume-' },
      },
      select: { sourceId: true, updatedAt: true },
    });
    const committedAt = new Map(
      committed.map((food) => [food.sourceId, food.updatedAt.toISOString()]),
    );

    const resumed = await core.resumeFromPath({
      importId: failed.id,
      path: directory,
      source: TEST_ADAPTER_SOURCE,
    });
    expect(resumed.datasets[0]?.importId).toBe(failed.id);
    const after = await prisma.referenceImport.findUniqueOrThrow({
      where: { id: failed.id },
    });
    expect(after.translationStatus).toBe('SUCCEEDED');
    expect(after.stagingPurgedAt).toBeInstanceOf(Date);
    expect(await catalogSnapshot(prisma)).toEqual(baselineFoods);
    const afterResume = await catalogFoods(prisma).findMany({
      where: {
        source: TEST_ADAPTER_SOURCE,
        sourceId: { in: [...committedAt.keys()] },
      },
      select: { sourceId: true, updatedAt: true },
    });
    for (const food of afterResume) {
      expect(food.updatedAt.toISOString()).toBe(committedAt.get(food.sourceId));
    }
    expect(baseline.datasets[0]?.totalImportedCount).toBe(260);
    expect(
      await catalogFoods(prisma).count({
        where: {
          source: TEST_ADAPTER_SOURCE,
          sourceId: { startsWith: 'resume-' },
        },
      }),
    ).toBe(260);
  });

  it('resumes after a staging failure by rereading the same files', async () => {
    const directory = await writeFoods(temps, [
      {
        sourceId: 'resume-stage-a',
        name: 'Stage A',
        amount: '1.000000',
      },
      {
        sourceId: 'resume-stage-b',
        name: 'Stage B',
        amount: '1.000000',
      },
    ]);
    const { fingerprintInputFiles, listDirectoryInputFiles } =
      await import('../src/reference-data/pipeline/reference-import-checkpoint.js');
    const files = await fingerprintInputFiles(
      await listDirectoryInputFiles(directory),
    );
    const failed = await prisma.referenceImport.create({
      data: {
        sourceCode: TEST_ADAPTER_SOURCE,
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
        datasetVersion: 'Test CNF fixture resume staging',
        loadedAt: new Date(),
        translationStatus: 'FAILED',
        errorMessage: 'Test CNF staging load failed.',
        keepStaging: false,
        stagingPurgedAt: new Date(),
        stagingRowCount: 1,
        checkpointPhase: 'staging',
        checkpointOrdinal: 0,
        checkpointFiles: files as unknown as Prisma.InputJsonValue,
        checkpointOptions: { keepStaging: false },
        checkpointCounts: {
          processedRows: 0,
          entityCounts: {},
        },
        resumeExpiresAt: new Date(Date.now() + 60_000),
      },
    });
    const resumed = await core.resumeFromPath({
      importId: failed.id,
      path: directory,
      source: TEST_ADAPTER_SOURCE,
    });
    expect(resumed.datasets[0]?.totalImportedCount).toBe(2);
    const after = await prisma.referenceImport.findUniqueOrThrow({
      where: { id: failed.id },
    });
    expect(after.translationStatus).toBe('SUCCEEDED');
    expect(after.stagingPurgedAt).toBeInstanceOf(Date);
    expect(
      await catalogFoods(prisma).count({
        where: {
          source: TEST_ADAPTER_SOURCE,
          sourceId: { in: ['resume-stage-a', 'resume-stage-b'] },
        },
      }),
    ).toBe(2);
  });

  it('keeps failed staging when keepStaging is set and can resume from it', async () => {
    const directory = await writeFoods(temps, [
      {
        sourceId: 'resume-keep-fail',
        name: 'Keep fail',
        amount: '1.000000',
        failTranslation: true,
      },
    ]);
    await expect(
      core.importFromPath({
        source: TEST_ADAPTER_SOURCE,
        path: directory,
        datasetVersion: 'Test CNF fixture resume keep',
        keepStaging: true,
      }),
    ).rejects.toThrow(/translation failed/);
    const failed = await prisma.referenceImport.findFirstOrThrow({
      where: { datasetVersion: 'Test CNF fixture resume keep' },
    });
    expect(failed.keepStaging).toBe(true);
    expect(failed.stagingPurgedAt).toBeNull();
    expect(await testStagingCount(prisma, failed.id)).toBeGreaterThan(0);
  });

  it('rejects a changed file and a superseded import without writing foods', async () => {
    const directory = await writeFoods(temps, [
      { sourceId: 'resume-reject', name: 'Reject', amount: '1.000000' },
    ]);
    let transactions = 0;
    const original = prisma.$transaction.bind(prisma);
    prisma.$transaction = (async (...args: Parameters<typeof original>) => {
      const result = await original(...args);
      transactions += 1;
      if (transactions === 2) {
        throw new Error('simulated catalog crash');
      }
      return result;
    }) as typeof prisma.$transaction;
    await expect(
      core.importFromPath({
        source: TEST_ADAPTER_SOURCE,
        path: directory,
        datasetVersion: 'Test CNF fixture resume reject',
        keepStaging: false,
      }),
    ).rejects.toThrow(/simulated catalog crash/);
    prisma.$transaction = original;
    const failed = await prisma.referenceImport.findFirstOrThrow({
      where: { datasetVersion: 'Test CNF fixture resume reject' },
    });
    const before = await catalogFoods(prisma).count({
      where: { source: TEST_ADAPTER_SOURCE },
    });
    await writeFile(
      join(directory, 'foods.json'),
      JSON.stringify({
        foods: [
          { sourceId: 'resume-reject', name: 'Changed', amount: '1.000000' },
        ],
      }),
    );
    await expect(
      core.resumeFromPath({
        importId: failed.id,
        path: directory,
        source: TEST_ADAPTER_SOURCE,
      }),
    ).rejects.toThrow(/do not match|checkpoint was left unchanged/);
    expect(
      await catalogFoods(prisma).count({
        where: { source: TEST_ADAPTER_SOURCE },
      }),
    ).toBe(before);

    await writeFoodsAt(directory, [
      { sourceId: 'resume-reject', name: 'Reject', amount: '1.000000' },
    ]);
    const newer = await writeFoods(temps, [
      { sourceId: 'resume-newer', name: 'Newer', amount: '1.000000' },
    ]);
    await core.importFromPath({
      source: TEST_ADAPTER_SOURCE,
      path: newer,
      datasetVersion: 'Test CNF fixture resume newer',
      keepStaging: false,
    });
    await expect(
      core.resumeFromPath({
        importId: failed.id,
        path: directory,
        source: TEST_ADAPTER_SOURCE,
      }),
    ).rejects.toThrow(/no longer resumable/);
  });

  it('recovers an interrupted translation and leaves an active load alone', async () => {
    const interrupted = await prisma.referenceImport.create({
      data: {
        sourceCode: TEST_ADAPTER_SOURCE,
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
        datasetVersion: 'Test CNF fixture interrupted translation',
        loadedAt: new Date(),
        translationStatus: 'LOADED',
        checkpointPhase: 'writing',
        checkpointOrdinal: 0,
        checkpointFiles: [{ name: 'foods.json', sha256: 'abc' }],
        checkpointOptions: { keepStaging: false },
        resumeExpiresAt: new Date(Date.now() + 60_000),
      },
    });
    await prisma.$executeRaw`
      INSERT INTO "NutritionTestStaging" ("importId", "sourceId", name, amount, "failTranslation")
      VALUES (${interrupted.id}::uuid, 'resume-interrupted', 'Interrupted', '1.000000', false)
    `;
    await core.recoverInterruptedImports();
    const recovered = await prisma.referenceImport.findUniqueOrThrow({
      where: { id: interrupted.id },
    });
    expect(recovered.translationStatus).toBe('FAILED');
    expect(recovered.stagingPurgedAt).toBeInstanceOf(Date);

    const active = await prisma.referenceImport.create({
      data: {
        sourceCode: TEST_ADAPTER_SOURCE,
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
        datasetVersion: 'Test CNF fixture active load',
        loadedAt: new Date(),
        translationStatus: 'LOADING',
      },
    });
    await withReferenceStagingLoadLock(active.id, async () => {
      await core.recoverInterruptedImports();
      const still = await prisma.referenceImport.findUniqueOrThrow({
        where: { id: active.id },
      });
      expect(still.translationStatus).toBe('LOADING');
    });
  });
});

function manyFoods(count: number): Array<{
  sourceId: string;
  name: string;
  amount: string;
}> {
  return Array.from({ length: count }, (_, index) => ({
    sourceId: `resume-${String(index + 1).padStart(3, '0')}`,
    name: `Resume food ${index + 1}`,
    amount: '1.000000',
  }));
}

async function writeFoodsAt(
  directory: string,
  foods: Array<{
    sourceId: string;
    name: string;
    amount: string;
    failLoad?: boolean;
    failTranslation?: boolean;
  }>,
): Promise<void> {
  await writeFile(join(directory, 'foods.json'), JSON.stringify({ foods }));
}

async function catalogSnapshot(prisma: PrismaService): Promise<
  Array<{
    sourceId: string | null;
    name: string;
    nutrients: number;
    portions: number;
  }>
> {
  const foods = await catalogFoods(prisma).findMany({
    where: {
      source: TEST_ADAPTER_SOURCE,
      sourceId: { startsWith: 'resume-' },
    },
    include: { nutrients: true, portions: true },
    orderBy: { sourceId: 'asc' },
  });
  return foods.map((food) => ({
    sourceId: food.sourceId,
    name: food.name,
    nutrients: food.nutrients.length,
    portions: food.portions.length,
  }));
}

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
  await deleteCatalogFoods(prisma, {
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
  await prisma.referenceImport.deleteMany({
    where: {
      OR: [
        { datasetVersion: { startsWith: 'Test CNF fixture' } },
        {
          datasetVersion: { startsWith: 'FoodData Central fixture isolation' },
        },
        { datasetVersion: { startsWith: 'FoodData Central fixture busy' } },
        { datasetVersion: { startsWith: 'Test CNF fixture resume' } },
        { datasetVersion: { startsWith: 'Test CNF fixture interrupted' } },
        { datasetVersion: { startsWith: 'Test CNF fixture active' } },
      ],
    },
  });
}
