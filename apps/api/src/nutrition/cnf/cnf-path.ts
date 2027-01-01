import { realpath, stat } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { hasControlCharacter } from '../../repository/plain-text.js';
import { NutritionIngestionError } from '../nutrition-ingestion.error.js';
import { isPathInsideRoot, readUsdaImportRoot } from '../usda-path.js';

const PATH_MAX = 4096;

export interface ResolvedCnfImportPath {
  readonly resolved: string;
  readonly kind: 'zip' | 'directory';
}

/**
 * Resolve a CNF ZIP or extracted directory.
 * When USDA_IMPORT_ROOT is set, the real path must stay inside it, including
 * symlinks. The CLI may import an absolute path when that root is unset.
 * The admin HTTP route requires the root.
 */
export async function resolveCnfImportPath(input: {
  requestedPath: string;
  root?: string | null;
  cwd: string;
  requireRoot?: boolean;
}): Promise<ResolvedCnfImportPath> {
  const requested = validatePathText(input.requestedPath);
  const root = input.root === undefined ? readUsdaImportRoot() : input.root;
  if (input.requireRoot === true && root === null) {
    throw new NutritionIngestionError(
      'USDA_IMPORT_ROOT is not set. Set it to the directory that contains extracted nutrition files before starting an import from the API.',
    );
  }
  const rootReal =
    root === null
      ? null
      : await existingPath(
          root,
          'USDA_IMPORT_ROOT was not found or is not a directory.',
          true,
        );
  const candidate = resolveCandidate(requested, rootReal, input.cwd);
  if (rootReal !== null && !isPathInsideRoot(rootReal, candidate)) {
    throw new NutritionIngestionError(
      'CNF import path is outside the allowed directory.',
    );
  }

  let resolved: string;
  try {
    resolved = await realpath(candidate);
  } catch (error: unknown) {
    if (isNotFound(error)) {
      throw new NutritionIngestionError(
        `CNF import path was not found: ${candidate}`,
      );
    }
    throw new NutritionIngestionError(
      `CNF import path could not be read: ${errorText(error)}`,
    );
  }

  if (rootReal !== null && !isPathInsideRoot(rootReal, resolved)) {
    throw new NutritionIngestionError(
      'CNF import path is outside the allowed directory.',
    );
  }

  const info = await stat(resolved);
  if (info.isDirectory()) {
    return { resolved, kind: 'directory' };
  }
  if (info.isFile() && resolved.toLowerCase().endsWith('.zip')) {
    return { resolved, kind: 'zip' };
  }
  throw new NutritionIngestionError(
    'CNF import path must be the official ZIP or a directory that contains Food_Name.csv.',
  );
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

async function existingPath(
  path: string,
  missingMessage: string,
  directoryOnly: boolean,
): Promise<string> {
  let resolved: string;
  try {
    resolved = await realpath(path);
  } catch (error: unknown) {
    if (isNotFound(error)) {
      throw new NutritionIngestionError(missingMessage);
    }
    throw new NutritionIngestionError(
      `CNF import path could not be read: ${errorText(error)}`,
    );
  }
  const info = await stat(resolved);
  if (directoryOnly && !info.isDirectory()) {
    throw new NutritionIngestionError(missingMessage);
  }
  return resolved;
}

function validatePathText(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new NutritionIngestionError('CNF import path is empty.');
  }
  if (trimmed.length > PATH_MAX) {
    throw new NutritionIngestionError(
      `CNF import path is longer than ${PATH_MAX} characters.`,
    );
  }
  if (trimmed.includes('\0') || hasControlCharacter(trimmed)) {
    throw new NutritionIngestionError(
      'CNF import path contains a control character.',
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
