import { realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { hasControlCharacter } from '../repository/plain-text.js';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';

const PATH_MAX = 4096;

/**
 * Directory the API may read USDA files from.
 * Empty and missing are both unset. The CLI may import an absolute path
 * when this is unset. The HTTP endpoint may not.
 */
export function readUsdaImportRoot(
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const value = env.USDA_IMPORT_ROOT;
  if (value === undefined) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** True when `candidate` is `root` or a path inside it. Both must be absolute. */
export function isPathInsideRoot(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  if (rel === '') {
    return true;
  }
  return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/**
 * Resolve a USDA dataset directory.
 * When `root` is set, the real path must stay inside it, including symlinks.
 * A path outside that directory is rejected before this reports whether it exists.
 */
export async function resolveUsdaImportDirectory(input: {
  requestedPath: string;
  root: string | null;
  cwd: string;
  requireRoot: boolean;
}): Promise<string> {
  const requested = validatePathText(input.requestedPath);
  if (input.requireRoot && input.root === null) {
    throw new NutritionIngestionError(
      'USDA_IMPORT_ROOT is not set. Set it to the directory that contains extracted USDA CSV files before starting an import from the API.',
    );
  }

  const rootReal =
    input.root === null
      ? null
      : await existingDirectory(
          input.root,
          'USDA_IMPORT_ROOT was not found or is not a directory.',
        );
  const candidate = resolveCandidate(requested, rootReal, input.cwd);
  if (rootReal !== null && !isPathInsideRoot(rootReal, candidate)) {
    throw new NutritionIngestionError(
      'USDA import path is outside the allowed directory.',
    );
  }

  let resolved: string;
  try {
    resolved = await realpath(candidate);
  } catch (error: unknown) {
    if (isNotFound(error)) {
      throw new NutritionIngestionError(
        `USDA import path was not found: ${candidate}`,
      );
    }
    throw new NutritionIngestionError(
      `USDA import path could not be read: ${errorText(error)}`,
    );
  }

  if (rootReal !== null && !isPathInsideRoot(rootReal, resolved)) {
    throw new NutritionIngestionError(
      'USDA import path is outside the allowed directory.',
    );
  }

  const info = await stat(resolved);
  if (!info.isDirectory()) {
    throw new NutritionIngestionError(
      'USDA import path must be a directory that contains food.csv.',
    );
  }
  return resolved;
}

function resolveCandidate(
  requested: string,
  rootReal: string | null,
  cwd: string,
): string {
  if (isAbsolute(requested)) {
    return resolve(requested);
  }
  if (rootReal !== null) {
    return resolve(rootReal, requested);
  }
  return resolve(cwd, requested);
}

async function existingDirectory(
  path: string,
  missingMessage: string,
): Promise<string> {
  let resolved: string;
  try {
    resolved = await realpath(path);
  } catch (error: unknown) {
    if (isNotFound(error)) {
      throw new NutritionIngestionError(missingMessage);
    }
    throw new NutritionIngestionError(
      `USDA import path could not be read: ${errorText(error)}`,
    );
  }
  const info = await stat(resolved);
  if (!info.isDirectory()) {
    throw new NutritionIngestionError(missingMessage);
  }
  return resolved;
}

function validatePathText(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new NutritionIngestionError('USDA import path is empty.');
  }
  if (trimmed.length > PATH_MAX) {
    throw new NutritionIngestionError(
      `USDA import path is longer than ${PATH_MAX} characters.`,
    );
  }
  if (trimmed.includes('\0') || hasControlCharacter(trimmed)) {
    throw new NutritionIngestionError(
      'USDA import path contains a control character.',
    );
  }
  return trimmed;
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'ENOENT'
  );
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}
