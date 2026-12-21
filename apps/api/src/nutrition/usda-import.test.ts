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
      '777001',
    ]);
    expect(rows.brandedFoods).toEqual([]);
    expect(rows.foodNutrients.some((row) => row.fdcId === '555001')).toBe(
      false,
    );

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
      'usda-files.ts',
      'usda-path.ts',
      'usda-import-cli.ts',
      'nutrition-import.controller.ts',
      'nutrition-import.authorizer.ts',
      '../jobs/usda-import.processor.ts',
      '../jobs/usda-import-queue.service.ts',
      '../jobs/usda-import-job.ts',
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
