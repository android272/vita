import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';

const PREFIX = 'vita-usda-';

export function usdaTempRoot(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.USDA_IMPORT_TEMP?.trim();
  if (configured !== undefined && configured !== '') {
    return configured;
  }
  return join(tmpdir(), 'vita-usda');
}

/** Create a private directory for one download or upload. */
export async function createUsdaTempDir(
  env: NodeJS.ProcessEnv = process.env,
): Promise<string> {
  const root = usdaTempRoot(env);
  try {
    await mkdir(root, { recursive: true });
    return await mkdtemp(join(root, PREFIX));
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : 'unknown error';
    throw new NutritionIngestionError(
      `USDA temporary directory could not be created: ${detail}`,
    );
  }
}

/** Remove a managed temp directory. Missing paths are ignored. */
export async function removeUsdaTempDir(path: string | null): Promise<void> {
  if (path === null || path.trim() === '') {
    return;
  }
  await rm(path, { recursive: true, force: true });
}
