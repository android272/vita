import { createRequire } from 'node:module';
import { readDatabaseUrl } from '../../prisma/database-url.js';
import { NutritionIngestionError } from '../nutrition-ingestion.error.js';

interface PgQueryResult<T> {
  rows: T[];
}

interface PgClient {
  connect(): Promise<void>;
  query<T>(sql: string, params?: readonly unknown[]): Promise<PgQueryResult<T>>;
  end(): Promise<void>;
}

interface PgModule {
  Client: new (config: { connectionString: string }) => PgClient;
}

const require = createRequire(import.meta.url);
const pg = require('pg') as PgModule;

/**
 * Namespace so staging-load locks do not collide with other advisory locks.
 * Keep this value so a running import from before the shared core is still
 * recognized.
 */
const STAGING_LOCK_NAMESPACE = 198;

/** Shared session lock that serializes catalog writes across sources. */
const IMPORT_RUN_LOCK_KEYS: [number, number] = [199, 1];

export const NUTRITION_IMPORT_BUSY_MESSAGE =
  'A nutrition import is already running. Wait until it finishes before starting another.';

/**
 * Hold a session advisory lock for one import while its staging load runs.
 * A crash drops the connection and releases the lock, so the next bulk
 * import can tell an abandoned LOADING row from one that is still writing.
 */
export async function withNutritionStagingLoadLock<T>(
  importId: string,
  work: () => Promise<T>,
): Promise<T> {
  const client = await openLockClient();
  try {
    await lock(client, stagingLockKeys(importId));
    try {
      return await work();
    } finally {
      await unlock(client, stagingLockKeys(importId));
    }
  } finally {
    await client.end();
  }
}

/**
 * Run work only when this import's staging-load lock is free.
 * Returns undefined when another process is still loading that import.
 */
export async function tryWithNutritionStagingLoadLock<T>(
  importId: string,
  work: () => Promise<T>,
): Promise<T | undefined> {
  const client = await openLockClient();
  try {
    const locked = await tryLock(client, stagingLockKeys(importId));
    if (!locked) {
      return undefined;
    }
    try {
      return await work();
    } finally {
      await unlock(client, stagingLockKeys(importId));
    }
  } finally {
    await client.end();
  }
}

/**
 * Hold the shared import-run lock for the whole run.
 * Fail immediately when another CLI or worker already holds it.
 */
export async function withNutritionImportRunLock<T>(
  work: () => Promise<T>,
): Promise<T> {
  const client = await openLockClient();
  try {
    const locked = await tryLock(client, IMPORT_RUN_LOCK_KEYS);
    if (!locked) {
      throw new NutritionIngestionError(NUTRITION_IMPORT_BUSY_MESSAGE);
    }
    try {
      return await work();
    } finally {
      await unlock(client, IMPORT_RUN_LOCK_KEYS);
    }
  } finally {
    await client.end();
  }
}

/**
 * Same shared lock as imports. When the caller already holds it, run the
 * work without opening a second session that would wait on itself.
 */
export async function withNutritionImportRunLockHeld<T>(
  alreadyHeld: boolean,
  work: () => Promise<T>,
): Promise<T> {
  if (alreadyHeld) {
    return work();
  }
  return withNutritionImportRunLock(work);
}

/**
 * Run work only when the shared import-run lock is free.
 * Returns undefined when another CLI or worker is still importing.
 */
export async function tryWithNutritionImportRunLock<T>(
  work: () => Promise<T>,
): Promise<T | undefined> {
  const client = await openLockClient();
  try {
    const locked = await tryLock(client, IMPORT_RUN_LOCK_KEYS);
    if (!locked) {
      return undefined;
    }
    try {
      return await work();
    } finally {
      await unlock(client, IMPORT_RUN_LOCK_KEYS);
    }
  } finally {
    await client.end();
  }
}

/** Two int4 keys for pg_advisory_lock. Exported for tests. */
export function nutritionStagingLockKeys(importId: string): [number, number] {
  const hex = importId.replaceAll('-', '').toLowerCase();
  const high = signedInt32(hex.slice(0, 8));
  const low = signedInt32(hex.slice(8, 16));
  return [high ^ low, STAGING_LOCK_NAMESPACE];
}

export function nutritionImportRunLockKeys(): [number, number] {
  return IMPORT_RUN_LOCK_KEYS;
}

async function openLockClient(): Promise<PgClient> {
  const client = new pg.Client({ connectionString: readDatabaseUrl() });
  await client.connect();
  return client;
}

async function lock(
  client: PgClient,
  keys: readonly [number, number],
): Promise<void> {
  await client.query('SELECT pg_advisory_lock($1, $2)', [keys[0], keys[1]]);
}

async function tryLock(
  client: PgClient,
  keys: readonly [number, number],
): Promise<boolean> {
  const result = await client.query<{ locked: boolean }>(
    'SELECT pg_try_advisory_lock($1, $2) AS locked',
    [keys[0], keys[1]],
  );
  return result.rows[0]?.locked === true;
}

async function unlock(
  client: PgClient,
  keys: readonly [number, number],
): Promise<void> {
  await client.query('SELECT pg_advisory_unlock($1, $2)', [keys[0], keys[1]]);
}

function signedInt32(hex: string): number {
  const value = Number.parseInt(hex, 16);
  if (!Number.isFinite(value)) {
    return 0;
  }
  return value > 0x7fffffff ? value - 0x1_0000_0000 : value;
}

function stagingLockKeys(importId: string): [number, number] {
  return nutritionStagingLockKeys(importId);
}
