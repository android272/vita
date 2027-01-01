import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { Prisma } from '../../generated/prisma/client.js';
import { NutritionIngestionError } from '../nutrition-ingestion.error.js';
import type {
  NutritionSourceAdapter,
  NutritionSourceOptions,
} from './nutrition-source-adapter.js';

/** Resume stays available for 7 days after the last checkpoint. */
export const NUTRITION_IMPORT_RESUME_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const NUTRITION_IMPORT_CHECKPOINT_PHASES = [
  'reading',
  'staging',
  'validating',
  'writing',
  'purging',
] as const;

export type NutritionImportCheckpointPhase =
  (typeof NUTRITION_IMPORT_CHECKPOINT_PHASES)[number];

export interface NutritionImportFileFingerprint {
  name: string;
  sha256: string;
}

export interface NutritionImportCheckpointCounts {
  foodCount: number;
  nutrientCount: number;
  portionCount: number;
  processedRows: number;
}

export interface NutritionImportInputFile {
  name: string;
  path: string;
}

export interface NutritionImportCheckpointWrite {
  phase: NutritionImportCheckpointPhase;
  file: string | null;
  ordinal: number;
  counts: NutritionImportCheckpointCounts;
  options: NutritionSourceOptions;
  files: NutritionImportFileFingerprint[];
}

export function emptyCheckpointCounts(): NutritionImportCheckpointCounts {
  return {
    foodCount: 0,
    nutrientCount: 0,
    portionCount: 0,
    processedRows: 0,
  };
}

export function resumeExpiresAt(from: Date = new Date()): Date {
  return new Date(from.getTime() + NUTRITION_IMPORT_RESUME_TTL_MS);
}

export function checkpointWriteData(
  checkpoint: NutritionImportCheckpointWrite,
  now: Date = new Date(),
): {
  checkpointPhase: string;
  checkpointFile: string | null;
  checkpointOrdinal: number;
  checkpointCounts: Prisma.InputJsonValue;
  checkpointOptions: Prisma.InputJsonValue;
  checkpointFiles: Prisma.InputJsonValue;
  checkpointUpdatedAt: Date;
  resumeExpiresAt: Date;
} {
  return {
    checkpointPhase: checkpoint.phase,
    checkpointFile: checkpoint.file,
    checkpointOrdinal: checkpoint.ordinal,
    checkpointCounts: checkpoint.counts as unknown as Prisma.InputJsonValue,
    checkpointOptions: checkpoint.options as unknown as Prisma.InputJsonValue,
    checkpointFiles: checkpoint.files as unknown as Prisma.InputJsonValue,
    checkpointUpdatedAt: now,
    resumeExpiresAt: resumeExpiresAt(now),
  };
}

export function readCheckpointFiles(
  value: Prisma.JsonValue | null,
): NutritionImportFileFingerprint[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const files: NutritionImportFileFingerprint[] = [];
  for (const entry of value) {
    if (
      typeof entry !== 'object' ||
      entry === null ||
      Array.isArray(entry) ||
      typeof entry.name !== 'string' ||
      typeof entry.sha256 !== 'string'
    ) {
      throw new NutritionIngestionError(
        'Nutrition import checkpoint file fingerprints are invalid.',
      );
    }
    files.push({ name: entry.name, sha256: entry.sha256 });
  }
  return files;
}

export function readCheckpointOptions(
  value: Prisma.JsonValue | null,
): NutritionSourceOptions {
  if (value === null) {
    return {};
  }
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new NutritionIngestionError(
      'Nutrition import checkpoint options are invalid.',
    );
  }
  return value as NutritionSourceOptions;
}

export function readCheckpointCounts(
  value: Prisma.JsonValue | null,
): NutritionImportCheckpointCounts {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return emptyCheckpointCounts();
  }
  const record = value as Record<string, unknown>;
  return {
    foodCount: readCount(record.foodCount),
    nutrientCount: readCount(record.nutrientCount),
    portionCount: readCount(record.portionCount),
    processedRows: readCount(record.processedRows),
  };
}

export function optionsMatch(
  stored: NutritionSourceOptions,
  requested: NutritionSourceOptions,
): boolean {
  return stableJson(stored) === stableJson(requested);
}

export async function fingerprintNutritionFile(path: string): Promise<string> {
  const hash = createHash('sha256');
  const stream = createReadStream(path);
  for await (const chunk of stream) {
    hash.update(chunk);
  }
  return hash.digest('hex');
}

export async function fingerprintInputFiles(
  files: readonly NutritionImportInputFile[],
): Promise<NutritionImportFileFingerprint[]> {
  const fingerprints: NutritionImportFileFingerprint[] = [];
  for (const file of files) {
    fingerprints.push({
      name: file.name,
      sha256: await fingerprintNutritionFile(file.path),
    });
  }
  return fingerprints.sort((left, right) =>
    left.name.localeCompare(right.name),
  );
}

export async function listAdapterInputFiles(
  adapter: NutritionSourceAdapter,
  directory: string,
  options: NutritionSourceOptions,
): Promise<NutritionImportInputFile[]> {
  if (adapter.listInputFiles !== undefined) {
    return adapter.listInputFiles(directory, options);
  }
  return listDirectoryInputFiles(directory);
}

export async function listDirectoryInputFiles(
  directory: string,
): Promise<NutritionImportInputFile[]> {
  const info = await stat(directory);
  if (info.isFile()) {
    return [{ name: basename(directory), path: directory }];
  }
  const entries = await readdir(directory, { withFileTypes: true });
  const files: NutritionImportInputFile[] = [];
  for (const entry of entries) {
    if (!entry.isFile()) {
      continue;
    }
    files.push({ name: entry.name, path: join(directory, entry.name) });
  }
  return files.sort((left, right) => left.name.localeCompare(right.name));
}

export function fingerprintsMatch(
  stored: readonly NutritionImportFileFingerprint[],
  actual: readonly NutritionImportFileFingerprint[],
): boolean {
  if (stored.length === 0 || stored.length !== actual.length) {
    return false;
  }
  const actualByName = new Map(actual.map((file) => [file.name, file.sha256]));
  return stored.every((file) => actualByName.get(file.name) === file.sha256);
}

export function missingFingerprintNames(
  stored: readonly NutritionImportFileFingerprint[],
  actual: readonly NutritionImportFileFingerprint[],
): string[] {
  const actualNames = new Set(actual.map((file) => file.name));
  return stored
    .filter((file) => !actualNames.has(file.name))
    .map((file) => file.name);
}

function readCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : 0;
}

function stableJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortValue);
  }
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  const record = value as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(record).sort()) {
    sorted[key] = sortValue(record[key]);
  }
  return sorted;
}
