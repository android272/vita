import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  extractUsdaZip,
  listUsdaZipEntries,
  missingUsdaRequiredCsvFiles,
  UsdaZipError,
} from './usda-zip.js';
import { writeStoredZip } from './usda-zip-write.js';

const created: string[] = [];

describe('USDA zip extract', () => {
  afterEach(async () => {
    await Promise.all(
      created
        .splice(0)
        .map((path) => rm(path, { recursive: true, force: true })),
    );
  });

  it('extracts a stored zip into the destination', async () => {
    const destination = await mkdtemp(join(tmpdir(), 'vita-zip-'));
    created.push(destination);
    const zip = writeStoredZip({
      'foundation/food.csv': 'fdc_id\n1\n',
      'foundation/nutrient.csv': 'id\n1\n',
    });
    const result = await extractUsdaZip(zip, destination);
    expect(result.files.length).toBe(2);
    expect(
      await readFile(join(destination, 'foundation/food.csv'), 'utf8'),
    ).toBe('fdc_id\n1\n');
  });

  it('rejects zip-slip path traversal', async () => {
    const destination = await mkdtemp(join(tmpdir(), 'vita-zip-'));
    created.push(destination);
    const zip = writeStoredZip({
      '../escape.csv': 'nope',
    });
    expect(listUsdaZipEntries(zip)).toEqual(['../escape.csv']);
    await expect(extractUsdaZip(zip, destination)).rejects.toThrow(
      UsdaZipError,
    );
    await expect(extractUsdaZip(zip, destination)).rejects.toThrow(
      /outside the extract directory|not a safe relative path/,
    );
  });

  it('reports required CSV files missing from an incomplete archive', () => {
    const zip = writeStoredZip({
      'foundation/nutrient.csv': 'id\n1\n',
      'foundation/measure_unit.csv': 'id\n1\n',
      'foundation/food_category.csv': 'id\n1\n',
    });
    expect(missingUsdaRequiredCsvFiles(zip)).toEqual([
      'food.csv',
      'food_nutrient.csv',
      'food_portion.csv',
    ]);
  });

  it('rejects an absolute zip entry', async () => {
    const destination = await mkdtemp(join(tmpdir(), 'vita-zip-'));
    created.push(destination);
    const zip = writeStoredZip({
      '/tmp/escape.csv': 'nope',
    });
    await expect(extractUsdaZip(zip, destination)).rejects.toThrow(
      /absolute path/,
    );
  });
});
