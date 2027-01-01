import { basename } from 'node:path';
import { NutritionIngestionError } from '../nutrition-ingestion.error.js';
import {
  extractNutritionZip,
  listNutritionZipEntries,
  NutritionZipError,
  type NutritionZipExtractResult,
} from '../nutrition-zip.js';
import { CNF_REQUIRED_FILES } from './cnf-layout.js';

export type CnfZipExtractResult = NutritionZipExtractResult;

export async function extractCnfZip(
  zipBytes: Buffer,
  destination: string,
): Promise<CnfZipExtractResult> {
  try {
    return await extractNutritionZip(zipBytes, destination, { label: 'CNF' });
  } catch (error: unknown) {
    throw wrapCnfZipError(error);
  }
}

export function listCnfZipEntries(zipBytes: Buffer): string[] {
  try {
    return listNutritionZipEntries(zipBytes, 'CNF');
  } catch (error: unknown) {
    throw wrapCnfZipError(error);
  }
}

/**
 * Required CSV names missing from a CNF zip.
 * Entries may sit in a nested dataset directory. Names are matched without case.
 */
export function missingCnfRequiredCsvFiles(zipBytes: Buffer): string[] {
  const present = new Set(
    listCnfZipEntries(zipBytes)
      .filter((name) => !name.endsWith('/'))
      .map((name) => basename(name).toLowerCase()),
  );
  return CNF_REQUIRED_FILES.filter((name) => !present.has(name));
}

function wrapCnfZipError(error: unknown): NutritionIngestionError {
  if (error instanceof NutritionIngestionError) {
    return error;
  }
  const message =
    error instanceof NutritionZipError || error instanceof Error
      ? error.message
      : 'CNF zip could not be read.';
  return new NutritionIngestionError(message);
}
