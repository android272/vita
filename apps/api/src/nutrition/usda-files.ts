import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { parseCsv } from './csv.js';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';
import { USDA_BRANDED_DATA_TYPE } from './usda-plan.js';
import { USDA_OPTIONAL_FILES, USDA_REQUIRED_FILES } from './usda-layout.js';
import { isPathInsideRoot } from './usda-path.js';

const BRANDED_FILE = USDA_OPTIONAL_FILES[0];

/**
 * A dataset directory contains only Branded Foods.
 * The bulk importer skips it unless includeBranded is set.
 */
export class UsdaBrandedOnlyDatasetError extends NutritionIngestionError {
  readonly directory: string;

  constructor(directory: string) {
    super(
      `USDA directory ${directory} contains only Branded Foods. Set includeBranded to import it.`,
    );
    this.name = 'UsdaBrandedOnlyDatasetError';
    this.directory = directory;
  }
}

export interface PreparedUsdaFiles {
  files: Record<string, string>;
  /** Branded food rows left out of staging because includeBranded is false. */
  skippedBrandedFoods: number;
}

/**
 * Dataset directories under `directory`.
 * The directory itself is the dataset when it contains food.csv.
 * Otherwise each child directory that contains food.csv is a dataset.
 * A symlink that leaves `directory` is an error.
 */
export async function discoverUsdaDatasetDirectories(
  directory: string,
): Promise<string[]> {
  if (await isFile(join(directory, 'food.csv'))) {
    return [directory];
  }

  const entries = await readdir(directory, { withFileTypes: true });
  const found: string[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) {
      continue;
    }
    const childName = entry.name;
    if (childName === '.' || childName === '..') {
      continue;
    }
    const child = await resolveChildDirectory(directory, childName);
    if (child === null) {
      continue;
    }
    if (await isFile(join(child, 'food.csv'))) {
      found.push(child);
    }
  }
  found.sort((left, right) => left.localeCompare(right));
  if (found.length === 0) {
    throw new NutritionIngestionError(
      `No USDA food.csv was found in ${directory}. Point the importer at an extracted FoodData Central CSV directory, or at a directory whose children are those extracts.`,
    );
  }
  return found;
}

/** Read the CSV files this loader accepts. Missing optional branded_food.csv is omitted. */
export async function readUsdaDatasetFiles(
  directory: string,
): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  for (const name of USDA_REQUIRED_FILES) {
    files[name] = await readDatasetFile(directory, name);
  }
  try {
    files[BRANDED_FILE] = await readDatasetFile(directory, BRANDED_FILE);
  } catch (error: unknown) {
    if (!isNotFound(error)) {
      throw error;
    }
  }
  return files;
}

/**
 * Drop Branded Foods unless the caller opted in.
 * The returned text still goes through loadUsdaStaging, which validates columns.
 * A directory whose foods are all branded throws instead of staging them.
 */
export function prepareUsdaFiles(
  directory: string,
  files: Readonly<Record<string, string>>,
  includeBranded: boolean,
): PreparedUsdaFiles {
  if (includeBranded) {
    return { files: { ...files }, skippedBrandedFoods: 0 };
  }

  const foodText = files['food.csv'];
  if (foodText === undefined) {
    throw new NutritionIngestionError('USDA file "food.csv" is required.');
  }
  const parsed = parseFoodTable(foodText);
  const brandedIds = brandedFoodIds(parsed);
  if (brandedIds.size === 0) {
    const generic = { ...files };
    delete generic[BRANDED_FILE];
    return { files: generic, skippedBrandedFoods: 0 };
  }
  if (brandedIds.size === parsed.rows.length) {
    throw new UsdaBrandedOnlyDatasetError(directory);
  }

  const next: Record<string, string> = {
    ...files,
    'food.csv': serializeCsv(
      parsed.headers,
      parsed.rows.filter((row) => !brandedIds.has(fdcId(parsed, row))),
    ),
  };
  next['food_nutrient.csv'] = dropFdcRows(
    'food_nutrient.csv',
    files['food_nutrient.csv'],
    brandedIds,
  );
  next['food_portion.csv'] = dropFdcRows(
    'food_portion.csv',
    files['food_portion.csv'],
    brandedIds,
  );
  delete next[BRANDED_FILE];
  return { files: next, skippedBrandedFoods: brandedIds.size };
}

async function resolveChildDirectory(
  parent: string,
  name: string,
): Promise<string | null> {
  const child = join(parent, name);
  let resolved: string;
  try {
    resolved = await realpathFile(child);
  } catch (error: unknown) {
    if (isNotFound(error)) {
      return null;
    }
    throw new NutritionIngestionError(
      `USDA directory "${name}" could not be read: ${errorText(error)}`,
    );
  }
  if (!isPathInsideRoot(parent, resolved)) {
    throw new NutritionIngestionError(
      `USDA directory "${name}" resolves outside the import path.`,
    );
  }
  const info = await stat(resolved);
  if (!info.isDirectory()) {
    return null;
  }
  return resolved;
}

async function readDatasetFile(
  directory: string,
  name: string,
): Promise<string> {
  const path = join(directory, name);
  let resolved: string;
  try {
    resolved = await realpathFile(path);
  } catch (error: unknown) {
    if (isNotFound(error)) {
      throw Object.assign(
        new NutritionIngestionError(
          `USDA file "${name}" was not found in ${directory}.`,
        ),
        { code: 'ENOENT' },
      );
    }
    throw new NutritionIngestionError(
      `USDA file "${name}" could not be read: ${errorText(error)}`,
    );
  }
  if (!isPathInsideRoot(directory, resolved)) {
    throw new NutritionIngestionError(
      `USDA file "${name}" resolves outside the dataset directory.`,
    );
  }
  const info = await stat(resolved);
  if (!info.isFile()) {
    throw new NutritionIngestionError(
      `USDA file "${name}" in ${directory} is not a file.`,
    );
  }
  try {
    return await readFile(resolved, 'utf8');
  } catch (error: unknown) {
    throw new NutritionIngestionError(
      `USDA file "${name}" could not be read: ${errorText(error)}`,
    );
  }
}

function realpathFile(path: string): Promise<string> {
  return realpath(path);
}

async function isFile(path: string): Promise<boolean> {
  try {
    const info = await stat(path);
    return info.isFile();
  } catch (error: unknown) {
    if (isNotFound(error)) {
      return false;
    }
    throw new NutritionIngestionError(
      `USDA file "${basename(path)}" could not be read: ${errorText(error)}`,
    );
  }
}

function parseFoodTable(text: string): {
  headers: readonly string[];
  rows: readonly (readonly string[])[];
  dataTypeIndex: number;
  fdcIndex: number;
} {
  let parsed;
  try {
    parsed = parseCsv(text);
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'The CSV could not be parsed.';
    throw new NutritionIngestionError(
      `USDA food.csv could not be parsed: ${message}`,
    );
  }
  const dataTypeIndex = parsed.headers.indexOf('data_type');
  const fdcIndex = parsed.headers.indexOf('fdc_id');
  if (fdcIndex === -1) {
    throw new NutritionIngestionError(
      'USDA food.csv is missing required column "fdc_id".',
    );
  }
  if (dataTypeIndex === -1) {
    throw new NutritionIngestionError(
      'USDA food.csv is missing required column "data_type".',
    );
  }
  return {
    headers: parsed.headers,
    rows: parsed.rows,
    dataTypeIndex,
    fdcIndex,
  };
}

function brandedFoodIds(parsed: {
  rows: readonly (readonly string[])[];
  dataTypeIndex: number;
  fdcIndex: number;
}): Set<string> {
  const ids = new Set<string>();
  for (const row of parsed.rows) {
    const dataType = (row[parsed.dataTypeIndex] ?? '').trim();
    if (dataType !== USDA_BRANDED_DATA_TYPE) {
      continue;
    }
    const id = (row[parsed.fdcIndex] ?? '').trim();
    if (id !== '') {
      ids.add(id);
    }
  }
  return ids;
}

function fdcId(parsed: { fdcIndex: number }, row: readonly string[]): string {
  return (row[parsed.fdcIndex] ?? '').trim();
}

function dropFdcRows(
  fileName: string,
  text: string | undefined,
  brandedIds: ReadonlySet<string>,
): string {
  if (text === undefined) {
    throw new NutritionIngestionError(`USDA file "${fileName}" is required.`);
  }
  let parsed;
  try {
    parsed = parseCsv(text);
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'The CSV could not be parsed.';
    throw new NutritionIngestionError(
      `USDA ${fileName} could not be parsed: ${message}`,
    );
  }
  const fdcIndex = parsed.headers.indexOf('fdc_id');
  if (fdcIndex === -1) {
    throw new NutritionIngestionError(
      `USDA ${fileName} is missing required column "fdc_id".`,
    );
  }
  return serializeCsv(
    parsed.headers,
    parsed.rows.filter((row) => !brandedIds.has((row[fdcIndex] ?? '').trim())),
  );
}

function serializeCsv(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
): string {
  const lines = [headers.map(escapeCsv).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsv).join(','));
  }
  return `${lines.join('\n')}\n`;
}

function escapeCsv(value: string): string {
  if (/[",\n\r]/u.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'ENOENT'
  );
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}
