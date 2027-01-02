import { readFileSync } from 'node:fs';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { parseUsdaImportCli } from './usda-import-cli.js';
import {
  discoverUsdaDatasetDirectories,
  prepareUsdaFiles,
  readUsdaDatasetFiles,
  UsdaBrandedOnlyDatasetError,
} from './usda-files.js';
import { parseUsdaFiles } from './usda-layout.js';
import { isPathInsideRoot, resolveUsdaImportDirectory } from './usda-path.js';
import { usdaFixtureFiles } from './usda-fixture.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, 'fixtures');
const sampleDir = join(fixtures, 'usda-sample');
const brandedDir = join(fixtures, 'usda-branded-only');
const created: string[] = [];

describe('USDA import files and paths', () => {
  afterEach(async () => {
    await Promise.all(
      created
        .splice(0)
        .map((path) => rm(path, { recursive: true, force: true })),
    );
  });

  it('matches the committed sample fixture to the in-code USDA fixture', () => {
    const expected = usdaFixtureFiles();
    for (const [name, text] of Object.entries(expected)) {
      const disk = readFileSync(join(sampleDir, name), 'utf8');
      expect(disk.replaceAll('\r\n', '\n').trimEnd()).toBe(text.trimEnd());
    }
  });

  it('leaves branded foods out of staging unless includeBranded is set', () => {
    const files = usdaFixtureFiles();
    const prepared = prepareUsdaFiles(sampleDir, files, false);
    expect(prepared.skippedBrandedFoods).toBe(1);
    expect(prepared.files['branded_food.csv']).toBeUndefined();
    const rows = parseUsdaFiles(prepared.files);
    expect(rows.foods.map((food) => food.fdcId).sort()).toEqual([
      '167512',
      '321358',
    ]);
    expect(rows.brandedFoods).toEqual([]);
    expect(rows.foodNutrients.some((row) => row.fdcId === '555001')).toBe(
      false,
    );
    expect(rows.foods.some((food) => food.fdcId === '777001')).toBe(false);

    const branded = prepareUsdaFiles(sampleDir, files, true);
    expect(branded.skippedBrandedFoods).toBe(0);
    expect(parseUsdaFiles(branded.files).brandedFoods).toHaveLength(1);
  });

  it('refuses a directory that contains only Branded Foods', () => {
    const files = Object.fromEntries(
      [
        'food.csv',
        'nutrient.csv',
        'food_nutrient.csv',
        'food_portion.csv',
        'measure_unit.csv',
        'food_category.csv',
        'branded_food.csv',
      ].map((name) => [name, readFileSync(join(brandedDir, name), 'utf8')]),
    );
    expect(() => prepareUsdaFiles(brandedDir, files, false)).toThrow(
      UsdaBrandedOnlyDatasetError,
    );
    expect(() => prepareUsdaFiles(brandedDir, files, false)).toThrow(
      /only Branded Foods/,
    );
    expect(
      parseUsdaFiles(prepareUsdaFiles(brandedDir, files, true).files).foods,
    ).toHaveLength(1);
  });

  it('drops sub_sample_food rows with an empty description before staging', () => {
    const files = usdaFixtureFiles();
    files['food.csv'] = [
      files['food.csv']!.trimEnd(),
      '1757383,sub_sample_food,,16,2019-04-01,',
    ].join('\n');
    files['food_nutrient.csv'] = [
      files['food_nutrient.csv']!.trimEnd(),
      '8,1757383,1008,1,1,1,,,,,',
    ].join('\n');
    const prepared = prepareUsdaFiles(sampleDir, files, false);
    const rows = parseUsdaFiles(prepared.files);
    expect(rows.foods.map((food) => food.fdcId).sort()).toEqual([
      '167512',
      '321358',
    ]);
    expect(rows.foodNutrients.some((row) => row.fdcId === '1757383')).toBe(
      false,
    );
  });

  it('drops food_portion.csv rows whose fdc_id is empty', () => {
    const files = usdaFixtureFiles();
    files['food_portion.csv'] = [
      files['food_portion.csv']!.trimEnd(),
      '312552,,,,,,,,,,',
    ].join('\n');
    const prepared = prepareUsdaFiles(sampleDir, files, false);
    const rows = parseUsdaFiles(prepared.files);
    expect(rows.foodPortions.map((row) => row.usdaId).sort()).toEqual([
      '10',
      '11',
      '12',
    ]);
  });

  it('keeps every foundation_food row when foundation_food.csv is absent', () => {
    const files = foundationFilterFiles();
    const prepared = prepareUsdaFiles(sampleDir, files, false);
    expect(
      parseUsdaFiles(prepared.files)
        .foods.map((food) => food.fdcId)
        .sort(),
    ).toEqual(['321358', '321359']);
  });

  it('keeps only active foundation_food ids when foundation_food.csv is present', () => {
    const files = foundationFilterFiles();
    files['foundation_food.csv'] = [
      'fdc_id,NDB_number,footnote',
      '321358,,',
    ].join('\n');
    const prepared = prepareUsdaFiles(sampleDir, files, false);
    expect(prepared.files['foundation_food.csv']).toBeUndefined();
    const rows = parseUsdaFiles(prepared.files);
    expect(rows.foods.map((food) => food.fdcId)).toEqual(['321358']);
    expect(rows.foodNutrients.map((row) => row.fdcId)).toEqual(['321358']);
    expect(rows.foodPortions.map((row) => row.fdcId)).toEqual(['321358']);
  });

  it('discovers a dataset directory and a parent of dataset directories', async () => {
    await expect(discoverUsdaDatasetDirectories(sampleDir)).resolves.toEqual([
      sampleDir,
    ]);
    const parent = await mkdtemp(join(tmpdir(), 'usda-parent-'));
    created.push(parent);
    await mkdir(join(parent, 'branded'));
    await mkdir(join(parent, 'sample'));
    await writeFile(join(parent, 'branded', 'food.csv'), 'fdc_id\n');
    await writeFile(join(parent, 'sample', 'food.csv'), 'fdc_id\n');
    await expect(discoverUsdaDatasetDirectories(parent)).resolves.toEqual([
      join(parent, 'branded'),
      join(parent, 'sample'),
    ]);
  });

  it('rejects a path outside the allowed root, including a symlink', async () => {
    const root = await mkdtemp(join(tmpdir(), 'usda-root-'));
    const outside = await mkdtemp(join(tmpdir(), 'usda-out-'));
    created.push(root, outside);
    const dataset = join(root, 'foundation');
    await mkdir(dataset);
    await writeFile(join(dataset, 'food.csv'), 'fdc_id,data_type\n');
    await symlink(outside, join(root, 'escape'));

    await expect(
      resolveUsdaImportDirectory({
        requestedPath: 'foundation',
        root,
        cwd: outside,
        requireRoot: true,
      }),
    ).resolves.toBe(dataset);

    await expect(
      resolveUsdaImportDirectory({
        requestedPath: outside,
        root,
        cwd: root,
        requireRoot: true,
      }),
    ).rejects.toThrow(/outside the allowed directory/);

    await expect(
      resolveUsdaImportDirectory({
        requestedPath: 'escape',
        root,
        cwd: root,
        requireRoot: true,
      }),
    ).rejects.toThrow(/outside the allowed directory/);

    await expect(
      resolveUsdaImportDirectory({
        requestedPath: dataset,
        root: null,
        cwd: root,
        requireRoot: true,
      }),
    ).rejects.toThrow(/USDA_IMPORT_ROOT is not set/);
  });

  it('rejects a CSV symlink that leaves the dataset directory', async () => {
    const root = await mkdtemp(join(tmpdir(), 'usda-files-'));
    created.push(root);
    for (const name of [
      'food.csv',
      'food_nutrient.csv',
      'food_portion.csv',
      'measure_unit.csv',
      'food_category.csv',
    ]) {
      await writeFile(join(root, name), 'id\n');
    }
    await symlink('/etc/passwd', join(root, 'nutrient.csv'));
    await expect(readUsdaDatasetFiles(root)).rejects.toThrow(
      /resolves outside the dataset directory/,
    );
  });

  it('does not call USDA or any other network client from the importer', () => {
    const sources = [
      'usda-bulk-import.service.ts',
      'usda-source.adapter.ts',
      '../reference-data/pipeline/reference-import-core.service.ts',
      'usda-files.ts',
      'usda-path.ts',
      'usda-import-cli.ts',
      'nutrition-import.controller.ts',
      'nutrition-import.authorizer.ts',
      '../jobs/reference-import.processor.ts',
      '../jobs/reference-import-queue.service.ts',
      '../jobs/reference-import-job.ts',
    ];
    const combined = sources
      .map((name) => readFileSync(join(here, name), 'utf8'))
      .join('\n');
    expect(combined).not.toMatch(/\bfetch\s*\(/);
    expect(combined).not.toMatch(/fdc\.nal\.usda\.gov/);
    expect(combined).not.toMatch(/https?:\/\//);
    expect(combined).not.toMatch(/\bhttp\.request\b/);
    expect(combined).not.toMatch(/\baxios\b/);
  });

  it('treats a relative path inside the root as inside', () => {
    expect(isPathInsideRoot('/data/usda', '/data/usda/foundation')).toBe(true);
    expect(isPathInsideRoot('/data/usda', '/data/usda')).toBe(true);
    expect(isPathInsideRoot('/data/usda', '/data/other')).toBe(false);
    expect(isPathInsideRoot('/data/usda', '/etc/passwd')).toBe(false);
  });
});

function foundationFilterFiles(): Record<string, string> {
  const files = usdaFixtureFiles();
  files['food.csv'] = [
    'fdc_id,data_type,description,food_category_id,publication_date,market_country',
    '321358,foundation_food,"Hummus, commercial",16,2019-04-01,US',
    '321359,foundation_food,"Hummus, commercial duplicate",16,2019-04-01,US',
  ].join('\n');
  files['food_nutrient.csv'] = [
    'id,fdc_id,nutrient_id,amount,data_points,derivation_id,min,max,median,footnote,min_year_acquired',
    '1,321358,1008,166,1,1,,,,,',
    '2,321359,1008,166,1,1,,,,,',
  ].join('\n');
  files['food_portion.csv'] = [
    'id,fdc_id,seq_num,amount,measure_unit_id,portion_description,modifier,gram_weight,data_points,footnote,min_year_acquired',
    '10,321358,1,2.0,1001,,,33.90,21,,',
    '11,321359,1,2.0,1001,,,33.90,21,,',
  ].join('\n');
  delete files['branded_food.csv'];
  return files;
}

describe('USDA import CLI', () => {
  it('parses import flags and leaves branded and staging off by default', () => {
    expect(
      parseUsdaImportCli([
        'import',
        '--path',
        '/data/fdc',
        '--dataset-version',
        'FoodData Central December 2025',
      ]),
    ).toEqual({
      command: 'import',
      path: '/data/fdc',
      datasetVersion: 'FoodData Central December 2025',
      includeBranded: false,
      keepStaging: false,
    });
  });

  it('accepts include-branded, keep-staging, and prune', () => {
    expect(
      parseUsdaImportCli([
        'import',
        '--keep-staging',
        '--path',
        '/data/fdc',
        '--include-branded',
        '--dataset-version',
        'December 2025',
      ]),
    ).toMatchObject({ includeBranded: true, keepStaging: true });
    expect(parseUsdaImportCli(['prune'])).toEqual({
      command: 'prune',
      importId: null,
    });
    expect(
      parseUsdaImportCli([
        'report',
        '--import',
        '11111111-1111-4111-8111-111111111111',
      ]),
    ).toEqual({
      command: 'report',
      importId: '11111111-1111-4111-8111-111111111111',
    });
    expect(
      parseUsdaImportCli([
        'prune',
        '--import',
        '11111111-1111-4111-8111-111111111111',
      ]),
    ).toEqual({
      command: 'prune',
      importId: '11111111-1111-4111-8111-111111111111',
    });
  });

  it('rejects a missing path, an unknown flag, and branded on prune', () => {
    expect(() =>
      parseUsdaImportCli(['import', '--dataset-version', 'v']),
    ).toThrow(/requires --path/);
    expect(() =>
      parseUsdaImportCli([
        'import',
        '--path',
        '/data',
        '--dataset-version',
        'v',
        '--download',
      ]),
    ).toThrow(/--download/);
    expect(() => parseUsdaImportCli(['prune', '--include-branded'])).toThrow(
      /not valid/,
    );
  });
});
