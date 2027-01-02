import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { NutritionIngestionService } from '../src/nutrition/nutrition-ingestion.service.js';
import { UsdaBulkImportService } from '../src/nutrition/usda-bulk-import.service.js';
import {
  USDA_CATALOG_FOOD_GROUP,
  usdaWriteChunkSize,
} from '../src/nutrition/nutrition-write.js';
import { withUsdaStagingLoadLock } from '../src/nutrition/usda-staging-lock.js';
import {
  usdaFixtureBadAmount,
  usdaFixtureManyFoods,
} from '../src/nutrition/usda-fixture.js';
import { catalogFoods, deleteCatalogFoods } from './catalog-food.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the USDA import database tests.',
  );
}

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, '../src/nutrition/fixtures');
const sampleDir = join(fixtures, 'usda-sample');
const brandedDir = join(fixtures, 'usda-branded-only');
const VERSION = 'FoodData Central fixture bulk';
const KEEP_VERSION = 'FoodData Central fixture keep staging';
const BRANDED_VERSION = 'FoodData Central fixture include branded';
const FAIL_VERSION = 'FoodData Central fixture bad bulk';
const FAIL_KEEP_VERSION = 'FoodData Central fixture bad bulk keep';
const FAIL_RETRY_VERSION = 'FoodData Central fixture bad bulk retry';
const LEGACY_FAIL_VERSION = 'FoodData Central fixture legacy failed';
const LOADING_VERSION = 'FoodData Central fixture abandoned loading';
const RUNNING_VERSION = 'FoodData Central fixture running loading';
const BATCH_VERSION = 'FoodData Central fixture batched bulk';
const BATCH_FOOD_COUNT = usdaWriteChunkSize(12) + 1;
const GROUP_FAIL_VERSION = 'FoodData Central fixture failed catalog group bulk';
const GROUP_FOOD_COUNT = USDA_CATALOG_FOOD_GROUP + 1;
const PROGRESS_VERSION = 'FoodData Central fixture progress stage';
const SOURCE_IDS = [
  '321358',
  '167512',
  '555001',
  '777001',
  '555901',
  '9000101',
  '9000102',
];

describe('USDA bulk import', () => {
  let prisma: PrismaService;
  let ingestion: NutritionIngestionService;
  let imports: UsdaBulkImportService;
  const previousRoot = process.env.USDA_IMPORT_ROOT;
  const temps: string[] = [];

  beforeAll(async () => {
    delete process.env.USDA_IMPORT_ROOT;
    prisma = new PrismaService();
    await prisma.$connect();
    ingestion = new NutritionIngestionService(prisma);
    imports = new UsdaBulkImportService(prisma, ingestion);
    await removeRows(prisma);
  });

  afterAll(async () => {
    restoreRoot(previousRoot);
    if (prisma !== undefined) {
      await removeRows(prisma);
      await prisma.$disconnect();
    }
    await Promise.all(
      temps.map((path) => rm(path, { recursive: true, force: true })),
    );
  });

  it('imports the fixture, purges staging, and a second run does not duplicate foods', async () => {
    const first = await imports.importFromPath({
      path: sampleDir,
      datasetVersion: VERSION,
      includeBranded: false,
      keepStaging: false,
      requireImportRoot: false,
    });
    expect(first.skippedDirectories).toEqual([]);
    expect(first.datasets).toHaveLength(1);
    expect(first.datasets[0]).toMatchObject({
      foodCount: 2,
      nutrientCount: 2,
      portionCount: 3,
      keepStaging: false,
      includeBranded: false,
      skippedBrandedFoods: 1,
      stagingRowCount: expect.any(Number),
    });
    expect(first.datasets[0]?.stagingPurgedAt).toEqual(expect.any(String));
    expect(first.datasets[0]?.stagingRowCount ?? 0).toBeGreaterThan(0);

    const importId = first.datasets[0]?.importId ?? '';
    const audit = await prisma.referenceImport.findUniqueOrThrow({
      where: { id: importId },
    });
    expect(audit).toMatchObject({
      sourceCode: 'USDA_FDC',
      datasetVersion: VERSION,
      translationStatus: 'SUCCEEDED',
      totalImportedCount: 2,
    });
    expect(audit.stagingPurgedAt).toBeInstanceOf(Date);
    expect(await stagingCount(prisma, importId)).toBe(0);
    const report = first.datasets[0]?.report;
    expect(report).toMatchObject({ version: 1, complete: true });
    expect(report?.entities.foods).toMatchObject({
      read: 4,
      staged: 2,
      imported: 2,
      updated: 0,
      skipped: 2,
    });
    expect(
      report?.skipped.some((group) => group.reason === 'branded_excluded'),
    ).toBe(true);
    expect(JSON.stringify(report)).not.toContain('Hummus');
    expect(JSON.stringify(report)).not.toContain('BANANA CHIPS');

    const hummus = await catalogFoods(prisma).findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '321358' } },
    });
    expect(hummus).toMatchObject({
      source: 'USDA_FDC',
      sourceId: '321358',
      name: 'Hummus, commercial',
      householdId: null,
    });
    await expect(catalogIds(prisma)).resolves.toEqual(['167512', '321358']);

    const second = await imports.importFromPath({
      path: sampleDir,
      datasetVersion: VERSION,
      includeBranded: false,
      keepStaging: false,
      requireImportRoot: false,
    });
    const again = await catalogFoods(prisma).findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '321358' } },
    });
    expect(again.id).toBe(hummus.id);
    expect(await catalogIds(prisma)).toEqual(['167512', '321358']);
    const audits = await prisma.referenceImport.findMany({
      where: { datasetVersion: VERSION },
    });
    expect(audits).toHaveLength(2);
    expect(audits.every((row) => row.stagingPurgedAt !== null)).toBe(true);
    expect(second.datasets[0]?.importId).not.toBe(importId);
    expect(second.datasets[0]?.report?.entities.foods).toMatchObject({
      imported: 0,
      updated: 2,
    });
  });

  it('keeps staging when asked and prune deletes those rows', async () => {
    const result = await imports.importFromPath({
      path: sampleDir,
      datasetVersion: KEEP_VERSION,
      includeBranded: false,
      keepStaging: true,
      requireImportRoot: false,
    });
    const importId = result.datasets[0]?.importId ?? '';
    expect(result.datasets[0]?.stagingPurgedAt).toBeNull();
    const stored = await prisma.referenceImport.findUniqueOrThrow({
      where: { id: importId },
    });
    const usdaFoods = await prisma.usdaFood.findMany({
      where: { importId },
    });
    const usdaBrandedFoods = await prisma.usdaBrandedFood.findMany({
      where: { importId },
    });
    expect(stored.stagingPurgedAt).toBeNull();
    expect(usdaBrandedFoods).toEqual([]);
    expect(usdaFoods.map((row) => row.dataType).sort()).toEqual([
      'foundation_food',
      'sr_legacy_food',
    ]);

    const pruned = await imports.pruneStaging(importId);
    expect(pruned.purgedImportCount).toBe(1);
    expect(pruned.purgedRowCount).toBeGreaterThan(0);
    expect(await stagingCount(prisma, importId)).toBe(0);
    const after = await prisma.referenceImport.findUniqueOrThrow({
      where: { id: importId },
    });
    expect(after.translationStatus).toBe('SUCCEEDED');
    expect(after.stagingPurgedAt).toBeInstanceOf(Date);
    expect(after.totalImportedCount).toBe(2);
    expect(await catalogIds(prisma)).toEqual(['167512', '321358']);

    const again = await imports.pruneStaging(importId);
    expect(again.imports[0]?.alreadyPurged).toBe(true);
    expect(again.purgedRowCount).toBe(0);
    expect(again.imports[0]?.stagingRowCount).toBe(after.stagingRowCount);
  });

  it('leaves Branded Foods out unless includeBranded is set', async () => {
    await expect(catalogIds(prisma)).resolves.toEqual(['167512', '321358']);
    const branded = await imports.importFromPath({
      path: sampleDir,
      datasetVersion: BRANDED_VERSION,
      includeBranded: true,
      keepStaging: false,
      requireImportRoot: false,
    });
    expect(branded.datasets[0]?.skippedBrandedFoods).toBe(0);
    expect(branded.datasets[0]?.includeBranded).toBe(true);
    const chips = await catalogFoods(prisma).findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '555001' } },
    });
    expect(chips).toMatchObject({
      source: 'USDA_FDC',
      name: 'BANANA CHIPS',
      brand: 'Nice Bananas',
      householdId: null,
    });
    const sample = await catalogFoods(prisma).findUnique({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '777001' } },
    });
    expect(sample).toBeNull();
    expect(
      await catalogFoods(prisma).count({
        where: { source: 'USDA_FDC', sourceId: '321358' },
      }),
    ).toBe(1);
  });

  it('skips a branded-only directory and still imports generic foods beside it', async () => {
    process.env.USDA_IMPORT_ROOT = fixtures;
    try {
      const result = await imports.importFromPath({
        path: fixtures,
        datasetVersion: `${VERSION} library`,
        includeBranded: false,
        keepStaging: false,
        requireImportRoot: true,
      });
      expect(result.datasets).toHaveLength(1);
      expect(result.datasets[0]?.directory).toBe(sampleDir);
      expect(result.skippedDirectories).toHaveLength(1);
      expect(result.skippedDirectories[0]?.directory).toBe(brandedDir);
      expect(result.skippedDirectories[0]?.reason).toMatch(
        /only Branded Foods/,
      );
      const onlyBranded = await catalogFoods(prisma).findUnique({
        where: { source_sourceId: { source: 'USDA_FDC', sourceId: '555901' } },
      });
      expect(onlyBranded).toBeNull();
    } finally {
      delete process.env.USDA_IMPORT_ROOT;
    }
  });

  it('purges failed staging by default and does not publish a partial food', async () => {
    const directory = await writeBadAmountFixture(temps);
    await expect(catalogIds(prisma)).resolves.toEqual([
      '167512',
      '321358',
      '555001',
    ]);
    await expect(
      imports.importFromPath({
        path: directory,
        datasetVersion: FAIL_VERSION,
        includeBranded: false,
        keepStaging: false,
        requireImportRoot: false,
      }),
    ).rejects.toThrow(/9000102/);
    const failed = await prisma.referenceImport.findFirstOrThrow({
      where: { datasetVersion: FAIL_VERSION },
    });
    expect(failed.translationStatus).toBe('FAILED');
    expect(failed.keepStaging).toBe(false);
    expect(failed.stagingPurgedAt).toBeInstanceOf(Date);
    expect(failed.stagingRowCount ?? 0).toBeGreaterThan(0);
    expect(failed.errorMessage).toMatch(/9000102/);
    expect(await stagingCount(prisma, failed.id)).toBe(0);
    expect(
      await catalogFoods(prisma).findMany({
        where: { sourceId: { in: ['9000101', '9000102'] } },
      }),
    ).toEqual([]);
    await expect(catalogIds(prisma)).resolves.toEqual([
      '167512',
      '321358',
      '555001',
    ]);

    const pruned = await imports.pruneStaging(failed.id);
    expect(pruned.imports[0]?.alreadyPurged).toBe(true);
    expect(pruned.purgedRowCount).toBe(0);
  });

  it('keeps failed staging when keepStaging is set', async () => {
    const directory = await writeBadAmountFixture(temps);
    await expect(
      imports.importFromPath({
        path: directory,
        datasetVersion: FAIL_KEEP_VERSION,
        includeBranded: false,
        keepStaging: true,
        requireImportRoot: false,
      }),
    ).rejects.toThrow(/9000102/);
    const failed = await prisma.referenceImport.findFirstOrThrow({
      where: { datasetVersion: FAIL_KEEP_VERSION },
    });
    expect(failed.translationStatus).toBe('FAILED');
    expect(failed.keepStaging).toBe(true);
    expect(failed.stagingPurgedAt).toBeNull();
    expect(failed.errorMessage).toMatch(/9000102/);
    expect(await stagingCount(prisma, failed.id)).toBeGreaterThan(0);

    const pruned = await imports.pruneStaging(failed.id);
    expect(pruned.purgedRowCount).toBeGreaterThan(0);
    const after = await prisma.referenceImport.findUniqueOrThrow({
      where: { id: failed.id },
    });
    expect(after.translationStatus).toBe('FAILED');
    expect(after.stagingPurgedAt).toBeInstanceOf(Date);
    expect(await stagingCount(prisma, failed.id)).toBe(0);
  });

  it('does not accumulate staging when a failed import is retried', async () => {
    const directory = await writeBadAmountFixture(temps);
    for (const attempt of [1, 2]) {
      await expect(
        imports.importFromPath({
          path: directory,
          datasetVersion: FAIL_RETRY_VERSION,
          includeBranded: false,
          keepStaging: false,
          requireImportRoot: false,
        }),
      ).rejects.toThrow(/9000102/);
      const failed = await prisma.referenceImport.findMany({
        where: { datasetVersion: FAIL_RETRY_VERSION },
        orderBy: { loadedAt: 'asc' },
      });
      expect(failed).toHaveLength(attempt);
      for (const row of failed) {
        expect(row.translationStatus).toBe('FAILED');
        expect(row.stagingPurgedAt).toBeInstanceOf(Date);
        expect(await stagingCount(prisma, row.id)).toBe(0);
      }
    }
  });

  it('purges staging left by earlier failed imports and abandoned loads', async () => {
    const leftover = await ingestion.loadUsdaStaging({
      datasetVersion: LEGACY_FAIL_VERSION,
      files: usdaFixtureBadAmount(),
    });
    await expect(ingestion.translateUsdaImport(leftover.id)).rejects.toThrow(
      /9000102/,
    );
    const before = await prisma.referenceImport.findUniqueOrThrow({
      where: { id: leftover.id },
    });
    expect(before.translationStatus).toBe('FAILED');
    expect(before.keepStaging).toBe(false);
    expect(before.stagingPurgedAt).toBeNull();
    expect(await stagingCount(prisma, leftover.id)).toBeGreaterThan(0);

    const abandoned = await prisma.referenceImport.create({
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
        datasetVersion: LOADING_VERSION,
        loadedAt: new Date(),
        translationStatus: 'LOADING',
      },
    });
    await prisma.usdaFood.create({
      data: {
        importId: abandoned.id,
        fdcId: '9200101',
        dataType: 'foundation_food',
        description: 'Abandoned staging food',
        foodCategoryId: '16',
        publicationDate: '2019-04-01',
      },
    });

    const kept = await ingestion.loadUsdaStaging({
      datasetVersion: FAIL_KEEP_VERSION,
      files: usdaFixtureBadAmount(),
      keepStaging: true,
    });
    await expect(ingestion.translateUsdaImport(kept.id)).rejects.toThrow(
      /9000102/,
    );
    expect(await stagingCount(prisma, kept.id)).toBeGreaterThan(0);

    await imports.importFromPath({
      path: sampleDir,
      datasetVersion: `${VERSION} leftover sweep`,
      includeBranded: false,
      keepStaging: false,
      requireImportRoot: false,
    });

    const swept = await prisma.referenceImport.findUniqueOrThrow({
      where: { id: leftover.id },
    });
    expect(swept.translationStatus).toBe('FAILED');
    expect(swept.stagingPurgedAt).toBeInstanceOf(Date);
    expect(await stagingCount(prisma, leftover.id)).toBe(0);

    const abandonedAfter = await prisma.referenceImport.findUniqueOrThrow({
      where: { id: abandoned.id },
    });
    expect(abandonedAfter.translationStatus).toBe('FAILED');
    expect(abandonedAfter.stagingPurgedAt).toBeInstanceOf(Date);
    expect(await stagingCount(prisma, abandoned.id)).toBe(0);

    const keptAfter = await prisma.referenceImport.findUniqueOrThrow({
      where: { id: kept.id },
    });
    expect(keptAfter.keepStaging).toBe(true);
    expect(keptAfter.stagingPurgedAt).toBeNull();
    expect(await stagingCount(prisma, kept.id)).toBeGreaterThan(0);
    await expect(catalogIds(prisma)).resolves.toEqual([
      '167512',
      '321358',
      '555001',
    ]);
  });

  it('does not purge staging for a LOADING import that is still running', async () => {
    const running = await prisma.referenceImport.create({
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
        datasetVersion: RUNNING_VERSION,
        loadedAt: new Date(),
        translationStatus: 'LOADING',
      },
    });
    await prisma.usdaFood.create({
      data: {
        importId: running.id,
        fdcId: '9200102',
        dataType: 'foundation_food',
        description: 'Running staging food',
        foodCategoryId: '16',
        publicationDate: '2019-04-01',
      },
    });

    await withUsdaStagingLoadLock(running.id, async () => {
      await imports.importFromPath({
        path: sampleDir,
        datasetVersion: `${VERSION} running load`,
        includeBranded: false,
        keepStaging: false,
        requireImportRoot: false,
      });
      const stored = await prisma.referenceImport.findUniqueOrThrow({
        where: { id: running.id },
      });
      expect(stored.translationStatus).toBe('LOADING');
      expect(stored.stagingPurgedAt).toBeNull();
      expect(await stagingCount(prisma, running.id)).toBeGreaterThan(0);
    });
  });

  it('rejects a path outside USDA_IMPORT_ROOT', async () => {
    process.env.USDA_IMPORT_ROOT = sampleDir;
    try {
      await expect(
        imports.importFromPath({
          path: brandedDir,
          datasetVersion: VERSION,
          includeBranded: false,
          keepStaging: false,
          requireImportRoot: true,
        }),
      ).rejects.toThrow(/outside the allowed directory/);
      await expect(
        imports.importFromPath({
          path: sampleDir,
          datasetVersion: 'FoodData Central fixture inside root',
          includeBranded: false,
          keepStaging: false,
          requireImportRoot: true,
        }),
      ).resolves.toMatchObject({
        datasets: [expect.objectContaining({ foodCount: 2 })],
      });
    } finally {
      delete process.env.USDA_IMPORT_ROOT;
    }
  });

  it('reports the importing stage before the catalog write finishes', async () => {
    const phases: string[] = [];
    await imports.importFromPath(
      {
        path: sampleDir,
        datasetVersion: PROGRESS_VERSION,
        includeBranded: false,
        keepStaging: false,
        requireImportRoot: false,
      },
      {
        onProgress: (progress) => {
          phases.push(progress.phase);
        },
      },
    );
    expect(phases.indexOf('stage')).toBeGreaterThanOrEqual(0);
    expect(phases.indexOf('translate')).toBeGreaterThan(
      phases.indexOf('stage'),
    );
    expect(phases.indexOf('purge')).toBeGreaterThan(
      phases.indexOf('translate'),
    );
  });

  it('purges staging after a later catalog group fails and keeps earlier foods', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'usda-group-fail-'));
    temps.push(directory);
    const files = usdaFixtureManyFoods(GROUP_FOOD_COUNT);
    for (const [name, text] of Object.entries(files)) {
      await writeFile(join(directory, name), text);
    }
    const lastId = String(9_100_001 + GROUP_FOOD_COUNT - 1);
    await deleteCatalogFoods(prisma, {
      where: {
        source: 'USDA_FDC',
        sourceId: { gte: '9100001', lte: lastId },
      },
    });
    const transactions = await failOnCatalogFoodGroup(prisma, 2, async () => {
      await expect(
        imports.importFromPath({
          path: directory,
          datasetVersion: GROUP_FAIL_VERSION,
          includeBranded: false,
          keepStaging: false,
          requireImportRoot: false,
        }),
      ).rejects.toThrow(/simulated catalog group failure/);
    });
    expect(transactions).toBeGreaterThan(2);
    const failed = await prisma.referenceImport.findFirstOrThrow({
      where: { datasetVersion: GROUP_FAIL_VERSION },
    });
    expect(failed.translationStatus).toBe('FAILED');
    expect(failed.stagingPurgedAt).toBeInstanceOf(Date);
    expect(await stagingCount(prisma, failed.id)).toBe(0);
    const kept = await catalogFoods(prisma).findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '9100001' } },
      include: { nutrients: true, portions: true },
    });
    expect(kept.nutrients).toHaveLength(1);
    expect(kept.portions).toHaveLength(1);
    expect(
      await catalogFoods(prisma).findUnique({
        where: { source_sourceId: { source: 'USDA_FDC', sourceId: lastId } },
      }),
    ).toBeNull();

    const retried = await imports.importFromPath({
      path: directory,
      datasetVersion: GROUP_FAIL_VERSION,
      includeBranded: false,
      keepStaging: false,
      requireImportRoot: false,
    });
    expect(retried.datasets[0]?.foodCount).toBe(GROUP_FOOD_COUNT);
    const again = await catalogFoods(prisma).findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '9100001' } },
    });
    expect(again.id).toBe(kept.id);
    expect(
      await catalogFoods(prisma).count({
        where: {
          source: 'USDA_FDC',
          sourceId: { gte: '9100001', lte: lastId },
        },
      }),
    ).toBe(GROUP_FOOD_COUNT);
  });

  it('imports and purges more staging rows than one write batch', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'usda-batch-'));
    temps.push(directory);
    const files = usdaFixtureManyFoods(BATCH_FOOD_COUNT);
    for (const [name, text] of Object.entries(files)) {
      await writeFile(join(directory, name), text);
    }
    const first = await imports.importFromPath({
      path: directory,
      datasetVersion: BATCH_VERSION,
      includeBranded: false,
      keepStaging: false,
      requireImportRoot: false,
    });
    expect(first.datasets[0]?.foodCount).toBe(BATCH_FOOD_COUNT);
    expect(first.datasets[0]?.stagingPurgedAt).toEqual(expect.any(String));
    expect(first.datasets[0]?.stagingRowCount ?? 0).toBeGreaterThan(
      BATCH_FOOD_COUNT,
    );
    const firstId = await catalogFoods(prisma).findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '9100001' } },
    });
    const second = await imports.importFromPath({
      path: directory,
      datasetVersion: BATCH_VERSION,
      includeBranded: false,
      keepStaging: false,
      requireImportRoot: false,
    });
    expect(second.datasets[0]?.foodCount).toBe(BATCH_FOOD_COUNT);
    const again = await catalogFoods(prisma).findUniqueOrThrow({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '9100001' } },
    });
    expect(again.id).toBe(firstId.id);
    expect(
      await catalogFoods(prisma).count({
        where: {
          source: 'USDA_FDC',
          sourceId: { gte: '9100001', lte: '9199999' },
        },
      }),
    ).toBe(BATCH_FOOD_COUNT);
  });

  it('refuses an API import when USDA_IMPORT_ROOT is unset', async () => {
    delete process.env.USDA_IMPORT_ROOT;
    await expect(
      imports.importFromPath({
        path: sampleDir,
        datasetVersion: VERSION,
        includeBranded: false,
        keepStaging: false,
        requireImportRoot: true,
      }),
    ).rejects.toThrow(/USDA_IMPORT_ROOT is not set/);
  });
});

async function writeBadAmountFixture(temps: string[]): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'usda-bad-'));
  temps.push(directory);
  const files = usdaFixtureBadAmount();
  for (const [name, text] of Object.entries(files)) {
    await writeFile(join(directory, name), text);
  }
  return directory;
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

async function catalogIds(prisma: PrismaService): Promise<string[]> {
  const rows = await catalogFoods(prisma).findMany({
    where: { source: 'USDA_FDC', sourceId: { in: SOURCE_IDS } },
    select: { sourceId: true },
    orderBy: { sourceId: 'asc' },
  });
  return rows.map((row) => row.sourceId);
}

async function stagingCount(
  prisma: PrismaService,
  importId: string,
): Promise<number> {
  const [
    foods,
    nutrients,
    foodNutrients,
    portions,
    measures,
    categories,
    branded,
  ] = await Promise.all([
    prisma.usdaFood.count({ where: { importId } }),
    prisma.usdaNutrient.count({ where: { importId } }),
    prisma.usdaFoodNutrient.count({ where: { importId } }),
    prisma.usdaFoodPortion.count({ where: { importId } }),
    prisma.usdaMeasureUnit.count({ where: { importId } }),
    prisma.usdaFoodCategory.count({ where: { importId } }),
    prisma.usdaBrandedFood.count({ where: { importId } }),
  ]);
  return (
    foods +
    nutrients +
    foodNutrients +
    portions +
    measures +
    categories +
    branded
  );
}

async function removeRows(prisma: PrismaService): Promise<void> {
  await deleteCatalogFoods(prisma, {
    where: {
      source: 'USDA_FDC',
      OR: [
        { sourceId: { in: SOURCE_IDS } },
        { sourceId: { gte: '9100001', lte: '9199999' } },
      ],
    },
  });
  await prisma.nutrient.deleteMany({
    where: { code: { in: ['203', '205', '208', 'calories', 'protein'] } },
  });
  await prisma.referenceImport.deleteMany({
    where: { datasetVersion: { startsWith: 'FoodData Central fixture' } },
  });
}

function restoreRoot(previous: string | undefined): void {
  if (previous === undefined) {
    delete process.env.USDA_IMPORT_ROOT;
    return;
  }
  process.env.USDA_IMPORT_ROOT = previous;
}
