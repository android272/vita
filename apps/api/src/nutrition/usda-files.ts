import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { parseCsv } from './csv.js';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';
import {
  USDA_BRANDED_DATA_TYPE,
  USDA_DEFAULT_DATA_TYPES,
  USDA_KNOWN_DATA_TYPES,
} from './usda-plan.js';
import { USDA_OPTIONAL_FILES, USDA_REQUIRED_FILES } from './usda-layout.js';
import { isPathInsideRoot } from './usda-path.js';

const BRANDED_FILE = USDA_OPTIONAL_FILES[0];
const FOUNDATION_FOOD_FILE = 'foundation_food.csv';
const USDA_UNPUBLISHED_DATA_TYPES = new Set<string>(
  USDA_KNOWN_DATA_TYPES.filter(
    (dataType) =>
      dataType !== USDA_BRANDED_DATA_TYPE &&
      !USDA_DEFAULT_DATA_TYPES.some((published) => published === dataType),
  ),
);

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

/**
 * Read the CSV files this loader accepts.
 * Missing optional branded_food.csv and foundation_food.csv are omitted.
 * foundation_food.csv is used only to keep active Foundation Foods.
 */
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
  try {
    files[FOUNDATION_FOOD_FILE] = await readDatasetFile(
      directory,
      FOUNDATION_FOOD_FILE,
    );
  } catch (error: unknown) {
    if (!isNotFound(error)) {
      throw error;
    }
  }
  return files;
}

/**
 * Drop rows the catalog does not publish before staging.
 * Known non-published data types are always removed. Branded Foods are
 * removed unless the caller opted in. When foundation_food.csv is present,
 * foundation_food rows are limited to the active fdc_ids in that file.
 * Matching nutrient and portion rows are dropped, as are portion rows with
 * an empty fdc_id. The returned text still goes through loadUsdaStaging,
 * which validates columns. A directory whose foods are all branded throws
 * instead of staging them.
 */
export function prepareUsdaFiles(
  directory: string,
  files: Readonly<Record<string, string>>,
  includeBranded: boolean,
): PreparedUsdaFiles {
  const foodText = files['food.csv'];
  if (foodText === undefined) {
    throw new NutritionIngestionError('USDA file "food.csv" is required.');
  }
  const parsed = parseFoodTable(foodText);
  const brandedIds = brandedFoodIds(parsed);
  if (
    !includeBranded &&
    brandedIds.size > 0 &&
    brandedIds.size === parsed.rows.length
  ) {
    throw new UsdaBrandedOnlyDatasetError(directory);
  }

  const activeFoundationIds = readActiveFoundationIds(
    files[FOUNDATION_FOOD_FILE],
  );
  const excludedIds = excludedFoodIds(
    parsed,
    includeBranded,
    activeFoundationIds,
  );
  const keptFoods = parsed.rows.filter(
    (row) => !excludedIds.has(fdcId(parsed, row)),
  );
  const next: Record<string, string> = { ...files };
  if (keptFoods.length !== parsed.rows.length) {
    next['food.csv'] = serializeCsv(parsed.headers, keptFoods);
  }
  next['food_nutrient.csv'] = dropFdcRows(
    'food_nutrient.csv',
    files['food_nutrient.csv'],
    excludedIds,
    false,
  );
  next['food_portion.csv'] = dropFdcRows(
    'food_portion.csv',
    files['food_portion.csv'],
    excludedIds,
    true,
  );
  delete next[FOUNDATION_FOOD_FILE];
  if (!includeBranded) {
    delete next[BRANDED_FILE];
  }
  return {
    files: next,
    skippedBrandedFoods: includeBranded ? 0 : brandedIds.size,
  };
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

function excludedFoodIds(
  parsed: {
    rows: readonly (readonly string[])[];
    dataTypeIndex: number;
    fdcIndex: number;
  },
  includeBranded: boolean,
  activeFoundationIds: ReadonlySet<string> | null,
): Set<string> {
  const ids = new Set<string>();
  for (const row of parsed.rows) {
    const dataType = (row[parsed.dataTypeIndex] ?? '').trim();
    const id = fdcId(parsed, row);
    if (id === '') {
      continue;
    }
    if (!includeBranded && dataType === USDA_BRANDED_DATA_TYPE) {
      ids.add(id);
      continue;
    }
    if (USDA_UNPUBLISHED_DATA_TYPES.has(dataType)) {
      ids.add(id);
      continue;
    }
    if (
      dataType === 'foundation_food' &&
      activeFoundationIds !== null &&
      !activeFoundationIds.has(id)
    ) {
      ids.add(id);
    }
  }
  return ids;
}

function readActiveFoundationIds(text: string | undefined): Set<string> | null {
  if (text === undefined) {
    return null;
  }
  let parsed;
  try {
    parsed = parseCsv(text);
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'The CSV could not be parsed.';
    throw new NutritionIngestionError(
      `USDA ${FOUNDATION_FOOD_FILE} could not be parsed: ${message}`,
    );
  }
  const fdcIndex = parsed.headers.indexOf('fdc_id');
  if (fdcIndex === -1) {
    throw new NutritionIngestionError(
      `USDA ${FOUNDATION_FOOD_FILE} is missing required column "fdc_id".`,
    );
  }
  const ids = new Set<string>();
  for (const row of parsed.rows) {
    const id = (row[fdcIndex] ?? '').trim();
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
  excludedIds: ReadonlySet<string>,
  dropEmptyFdcId: boolean,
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
  const kept = parsed.rows.filter((row) => {
    const id = (row[fdcIndex] ?? '').trim();
    if (id === '') {
      return !dropEmptyFdcId;
    }
    return !excludedIds.has(id);
  });
  if (kept.length === parsed.rows.length) {
    return text;
  }
  return serializeCsv(parsed.headers, kept);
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
