import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { CnfBulkImportService } from '../src/nutrition/cnf/cnf-bulk-import.service.js';
import { cnfFixtureFiles } from '../src/nutrition/cnf/cnf-fixture.js';
import { createNutritionImportCore } from '../src/nutrition/create-nutrition-import-core.js';
import { ReferenceImportCoreService } from '../src/reference-data/pipeline/reference-import-core.service.js';
import { UsdaBulkImportService } from '../src/nutrition/usda-bulk-import.service.js';
import { NutritionIngestionService } from '../src/nutrition/nutrition-ingestion.service.js';
import { writeStoredZip } from '../src/nutrition/usda-zip-write.js';
import { catalogFoods, deleteCatalogFoods } from './catalog-food.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the CNF import tests.',
  );
}

const USDA_SAMPLE = join(process.cwd(), 'src/nutrition/fixtures/usda-sample');

describe('CNF nutrition import', () => {
  let prisma: PrismaService;
  let core: ReferenceImportCoreService;
  let cnf: CnfBulkImportService;
  let usda: UsdaBulkImportService;
  const temps: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    core = createNutritionImportCore(prisma);
    cnf = new CnfBulkImportService(prisma, core);
    usda = new UsdaBulkImportService(
      prisma,
      new NutritionIngestionService(prisma),
    );
    await removeRows(prisma);
  });

  afterAll(async () => {
    if (prisma !== undefined) {
      await removeRows(prisma);
      await prisma.$disconnect();
    }
    await Promise.all(
      temps.map((path) => rm(path, { recursive: true, force: true })),
    );
  });

  it('imports CNF beside USDA, keeps food ids on re-import, and purges staging', async () => {
    await usda.importFromPath({
      path: USDA_SAMPLE,
      datasetVersion: 'FoodData Central CNF isolation',
      includeBranded: false,
      keepStaging: false,
      requireImportRoot: false,
    });
    const directory = await writeFixture(temps, cnfFixtureFiles());
    const first = await cnf.importFromPath({
      path: directory,
      datasetVersion: 'Canadian Nutrient File fixture',
      keepStaging: false,
    });
    expect(first.datasets).toHaveLength(1);
    expect(first.datasets[0]?.foodCount).toBe(2);
    expect(first.datasets[0]?.stagingPurgedAt).not.toBeNull();
    const food = await catalogFoods(prisma).findUniqueOrThrow({
      where: { source_sourceId: { source: 'CNF', sourceId: '10' } },
    });
    expect(food.name).toBe('Cheese souffle');
    const french = await prisma.entityAlias.findFirst({
      where: { entityId: food.id, locale: 'fr' },
    });
    expect(french?.alias).toBe('Soufflé au fromage');
    const usdaFood = await catalogFoods(prisma).findUnique({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '321358' } },
    });
    expect(usdaFood).not.toBeNull();

    const second = await cnf.importFromPath({
      path: directory,
      datasetVersion: 'Canadian Nutrient File fixture reimport',
      keepStaging: false,
    });
    const again = await catalogFoods(prisma).findUniqueOrThrow({
      where: { source_sourceId: { source: 'CNF', sourceId: '10' } },
    });
    expect(again.id).toBe(food.id);
    expect(second.datasets[0]?.foodCount).toBe(2);
    expect(
      await catalogFoods(prisma).count({
        where: { source: 'CNF', sourceId: '10' },
      }),
    ).toBe(1);
    expect(await prisma.cnfFood.count()).toBe(0);
  });

  it('imports a ZIP, keeps staging when asked, and prune removes it', async () => {
    const zipPath = await writeZip(temps, cnfFixtureFiles());
    const kept = await cnf.importFromPath({
      path: zipPath,
      datasetVersion: 'Canadian Nutrient File fixture zip',
      keepStaging: true,
    });
    const importId = kept.datasets[0]?.importId;
    expect(importId).toBeDefined();
    expect(kept.datasets[0]?.keepStaging).toBe(true);
    expect(await prisma.cnfFood.count({ where: { importId } })).toBeGreaterThan(
      0,
    );
    const pruned = await core.pruneStaging({ importId, source: 'CNF' });
    expect(pruned.purgedRowCount).toBeGreaterThan(0);
    expect(await prisma.cnfFood.count({ where: { importId } })).toBe(0);
  });

  it('purges staging after a failed CNF import unless keepStaging is set', async () => {
    const directory = await writeFixture(temps, {
      ...cnfFixtureFiles(),
      'food_name.csv': 'Food_Code,Food_Description_FR\n10,Souffle\n',
    });
    await expect(
      cnf.importFromPath({
        path: directory,
        datasetVersion: 'Canadian Nutrient File fixture failed',
        keepStaging: false,
      }),
    ).rejects.toThrow(/missing required column/);
    const failed = await prisma.referenceImport.findFirst({
      where: { datasetVersion: 'Canadian Nutrient File fixture failed' },
    });
    expect(failed?.translationStatus).toBe('FAILED');
    expect(failed?.stagingPurgedAt).not.toBeNull();
    expect(await prisma.cnfFood.count()).toBe(0);
  });

  it('imports a windows-1252 copy of the fixture', async () => {
    const files = cnfFixtureFiles();
    const directory = await mkdtemp(join(tmpdir(), 'vita-cnf-1252-'));
    temps.push(directory);
    const published: Record<string, string> = {
      'food_name.csv': 'Food_Name.csv',
      'cnf_food_group.csv': 'CNF_Food_Group.csv',
      'nutrient_name.csv': 'Nutrient_Name.csv',
      'nutrient_amount.csv': 'Nutrient_Amount.csv',
      'measure_weight_conversion.csv': 'Measure_Weight_Conversion.csv',
      'measure_type.csv': 'Measure_Type.csv',
      'measure_name.csv': 'Measure_Name.csv',
    };
    for (const [canonical, name] of Object.entries(published)) {
      const text = (files[canonical] ?? '').replace(/^\uFEFF/, '');
      await writeFile(join(directory, name), encodeWindows1252(text));
    }
    const imported = await cnf.importFromPath({
      path: directory,
      datasetVersion: 'Canadian Nutrient File fixture windows-1252',
      keepStaging: false,
      encoding: 'windows-1252',
    });
    expect(imported.datasets[0]?.foodCount).toBe(2);
    const food = await catalogFoods(prisma).findUniqueOrThrow({
      where: { source_sourceId: { source: 'CNF', sourceId: '10' } },
    });
    const frenchAgain = await prisma.entityAlias.findFirst({
      where: { entityId: food.id, locale: 'fr' },
    });
    expect(frenchAgain?.alias).toBe('Soufflé au fromage');
  });
});

async function writeFixture(
  temps: string[],
  files: Record<string, string>,
): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'vita-cnf-fixture-'));
  temps.push(directory);
  const published: Record<string, string> = {
    'food_name.csv': 'Food_Name.csv',
    'cnf_food_group.csv': 'CNF_Food_Group.csv',
    'nutrient_name.csv': 'Nutrient_Name.csv',
    'nutrient_amount.csv': 'Nutrient_Amount.csv',
    'measure_weight_conversion.csv': 'Measure_Weight_Conversion.csv',
    'measure_type.csv': 'Measure_Type.csv',
    'measure_name.csv': 'Measure_Name.csv',
  };
  for (const [canonical, name] of Object.entries(published)) {
    await writeFile(join(directory, name), files[canonical] ?? '', 'utf8');
  }
  return directory;
}

async function writeZip(
  temps: string[],
  files: Record<string, string>,
): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'vita-cnf-zip-'));
  temps.push(directory);
  const published: Record<string, string> = {
    'Food_Name.csv': files['food_name.csv'] ?? '',
    'CNF_Food_Group.csv': files['cnf_food_group.csv'] ?? '',
    'Nutrient_Name.csv': files['nutrient_name.csv'] ?? '',
    'Nutrient_Amount.csv': files['nutrient_amount.csv'] ?? '',
    'Measure_Weight_Conversion.csv':
      files['measure_weight_conversion.csv'] ?? '',
    'Measure_Type.csv': files['measure_type.csv'] ?? '',
    'Measure_Name.csv': files['measure_name.csv'] ?? '',
  };
  const zipPath = join(directory, 'cnf.zip');
  await mkdir(directory, { recursive: true });
  await writeFile(zipPath, writeStoredZip(published));
  return zipPath;
}

function encodeWindows1252(text: string): Buffer {
  const bytes: number[] = [];
  for (const char of text) {
    const code = char.charCodeAt(0);
    if (code === 0xe9) {
      bytes.push(0xe9);
      continue;
    }
    if (code > 0xff) {
      throw new Error(`Cannot encode ${char} as windows-1252.`);
    }
    bytes.push(code);
  }
  return Buffer.from(bytes);
}

async function removeRows(prisma: PrismaService): Promise<void> {
  await deleteCatalogFoods(prisma, {
    where: {
      OR: [
        { source: 'CNF', sourceId: { in: ['10', '11', '12'] } },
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
        { datasetVersion: { startsWith: 'Canadian Nutrient File fixture' } },
        { datasetVersion: { startsWith: 'FoodData Central CNF isolation' } },
      ],
    },
  });
}
