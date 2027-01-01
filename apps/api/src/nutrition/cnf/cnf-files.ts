import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { NutritionIngestionError } from '../nutrition-ingestion.error.js';
import { isPathInsideRoot } from '../usda-path.js';
import { decodeCnfBytes, type CnfEncoding } from './cnf-encoding.js';
import { CNF_PUBLISHED_FILE_NAMES, CNF_REQUIRED_FILES } from './cnf-layout.js';

/**
 * Dataset directories under `directory`.
 * The directory itself is the dataset when it contains Food_Name.csv.
 * Otherwise each child directory that contains that file is a dataset.
 */
export async function discoverCnfDatasetDirectories(
  directory: string,
): Promise<string[]> {
  if (await hasCnfFoodFile(directory)) {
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
    if (await hasCnfFoodFile(child)) {
      found.push(child);
    }
  }
  found.sort((left, right) => left.localeCompare(right));
  if (found.length === 0) {
    throw new NutritionIngestionError(
      `No CNF Food_Name.csv was found in ${directory}. Point the importer at the official CNF ZIP or at an extracted directory that contains Food_Name.csv.`,
    );
  }
  return found;
}

export async function readCnfDatasetFiles(
  directory: string,
  encoding: CnfEncoding,
): Promise<Record<string, string>> {
  const present = await listDirectoryFiles(directory);
  const files: Record<string, string> = {};
  for (const canonical of CNF_REQUIRED_FILES) {
    const actual = findRequiredFile(present, canonical, directory);
    files[canonical] = await readDatasetFile(
      directory,
      actual,
      canonical,
      encoding,
    );
  }
  return files;
}

async function hasCnfFoodFile(directory: string): Promise<boolean> {
  try {
    const present = await listDirectoryFiles(directory);
    return present.some((name) => name.toLowerCase() === 'food_name.csv');
  } catch (error: unknown) {
    if (isNotFound(error)) {
      return false;
    }
    throw error;
  }
}

function findRequiredFile(
  present: readonly string[],
  canonical: string,
  directory: string,
): string {
  const matches = present.filter((name) => name.toLowerCase() === canonical);
  if (matches.length === 0) {
    throw new NutritionIngestionError(
      `CNF file "${CNF_PUBLISHED_FILE_NAMES[canonical] ?? canonical}" was not found in ${directory}.`,
    );
  }
  if (matches.length > 1) {
    throw new NutritionIngestionError(
      `CNF directory ${directory} contains more than one file named "${canonical}".`,
    );
  }
  return matches[0] ?? canonical;
}

async function listDirectoryFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  return entries.filter((entry) => entry.isFile()).map((entry) => entry.name);
}

async function resolveChildDirectory(
  parent: string,
  name: string,
): Promise<string | null> {
  const child = join(parent, name);
  let resolved: string;
  try {
    resolved = await realpath(child);
  } catch (error: unknown) {
    if (isNotFound(error)) {
      return null;
    }
    throw new NutritionIngestionError(
      `CNF directory "${name}" could not be read: ${errorText(error)}`,
    );
  }
  if (!isPathInsideRoot(parent, resolved)) {
    throw new NutritionIngestionError(
      `CNF directory "${name}" resolves outside the import path.`,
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
  actualName: string,
  canonical: string,
  encoding: CnfEncoding,
): Promise<string> {
  const path = join(directory, actualName);
  let resolved: string;
  try {
    resolved = await realpath(path);
  } catch (error: unknown) {
    if (isNotFound(error)) {
      throw new NutritionIngestionError(
        `CNF file "${canonical}" was not found in ${directory}.`,
      );
    }
    throw new NutritionIngestionError(
      `CNF file "${canonical}" could not be read: ${errorText(error)}`,
    );
  }
  if (!isPathInsideRoot(directory, resolved)) {
    throw new NutritionIngestionError(
      `CNF file "${canonical}" resolves outside the dataset directory.`,
    );
  }
  const info = await stat(resolved);
  if (!info.isFile()) {
    throw new NutritionIngestionError(
      `CNF file "${canonical}" in ${directory} is not a file.`,
    );
  }
  try {
    const bytes = await readFile(resolved);
    return decodeCnfBytes(bytes, encoding, basename(actualName));
  } catch (error: unknown) {
    if (error instanceof NutritionIngestionError) {
      throw error;
    }
    throw new NutritionIngestionError(
      `CNF file "${canonical}" could not be read: ${errorText(error)}`,
    );
  }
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
