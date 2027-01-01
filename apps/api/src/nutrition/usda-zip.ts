import { basename } from 'node:path';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';
import { USDA_REQUIRED_FILES } from './usda-layout.js';
import {
  extractNutritionZip,
  listNutritionZipEntries,
  NUTRITION_ZIP_MAX_COMPRESSED_BYTES,
  NUTRITION_ZIP_MAX_COMPRESSED_LABEL,
  NUTRITION_ZIP_MAX_UNCOMPRESSED_BYTES,
  NutritionZipError,
  type NutritionZipExtractResult,
} from './nutrition-zip.js';

export const USDA_ZIP_MAX_COMPRESSED_BYTES = NUTRITION_ZIP_MAX_COMPRESSED_BYTES;
export const USDA_ZIP_MAX_UNCOMPRESSED_BYTES =
  NUTRITION_ZIP_MAX_UNCOMPRESSED_BYTES;
export const USDA_ZIP_MAX_COMPRESSED_LABEL = NUTRITION_ZIP_MAX_COMPRESSED_LABEL;

export class UsdaZipError extends NutritionIngestionError {
  constructor(message: string) {
    super(message);
    this.name = 'UsdaZipError';
  }
}

export type UsdaZipExtractResult = NutritionZipExtractResult;

/**
 * Extract a USDA CSV zip into `destination`.
 * Entries that would leave that directory (zip-slip), absolute paths, and
 * encrypted or unsupported compression methods are rejected. Nothing is
 * written outside `destination`.
 */
export async function extractUsdaZip(
  zipBytes: Buffer,
  destination: string,
): Promise<UsdaZipExtractResult> {
  try {
    return await extractNutritionZip(zipBytes, destination, { label: 'USDA' });
  } catch (error: unknown) {
    throw wrapUsdaZipError(error);
  }
}

/** Read zip entry names without extracting. Used to reject zip-slip early. */
export function listUsdaZipEntries(zipBytes: Buffer): string[] {
  try {
    return listNutritionZipEntries(zipBytes, 'USDA');
  } catch (error: unknown) {
    throw wrapUsdaZipError(error);
  }
}

/**
 * Required CSV names missing from a USDA zip.
 * Entries may sit in a nested dataset directory.
 */
export function missingUsdaRequiredCsvFiles(zipBytes: Buffer): string[] {
  const present = new Set(
    listUsdaZipEntries(zipBytes)
      .filter((name) => !name.endsWith('/'))
      .map((name) => basename(name)),
  );
  return USDA_REQUIRED_FILES.filter((name) => !present.has(name));
}

function wrapUsdaZipError(error: unknown): UsdaZipError {
  if (error instanceof UsdaZipError) {
    return error;
  }
  const message =
    error instanceof NutritionZipError || error instanceof Error
      ? error.message
      : 'USDA zip could not be read.';
  return new UsdaZipError(message);
}
