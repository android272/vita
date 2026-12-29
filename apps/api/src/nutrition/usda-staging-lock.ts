import { createRequire } from 'node:module';
import { readDatabaseUrl } from '../prisma/database-url.js';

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

/** Namespace so USDA staging-load locks do not collide with other advisory locks. */
const USDA_STAGING_LOCK_NAMESPACE = 198;

/**
 * Hold a session advisory lock for one import while its staging load runs.
 * A crash drops the connection and releases the lock, so the next bulk
 * import can tell an abandoned LOADING row from one that is still writing.
 */
export async function withUsdaStagingLoadLock<T>(
  importId: string,
  work: () => Promise<T>,
): Promise<T> {
  const client = await openLockClient();
  try {
    await lock(client, importId);
    try {
      return await work();
    } finally {
      await unlock(client, importId);
    }
  } finally {
    await client.end();
  }
}

/**
 * Run work only when this import's staging-load lock is free.
 * Returns undefined when another process is still loading that import.
 */
export async function tryWithUsdaStagingLoadLock<T>(
  importId: string,
  work: () => Promise<T>,
): Promise<T | undefined> {
  const client = await openLockClient();
  try {
    const locked = await tryLock(client, importId);
    if (!locked) {
      return undefined;
    }
    try {
      return await work();
    } finally {
      await unlock(client, importId);
    }
  } finally {
    await client.end();
  }
}

/** Two int4 keys for pg_advisory_lock. Exported for tests. */
export function usdaStagingLockKeys(importId: string): [number, number] {
  const hex = importId.replaceAll('-', '').toLowerCase();
  const high = signedInt32(hex.slice(0, 8));
  const low = signedInt32(hex.slice(8, 16));
  return [high ^ low, USDA_STAGING_LOCK_NAMESPACE];
}

async function openLockClient(): Promise<PgClient> {
  const client = new pg.Client({ connectionString: readDatabaseUrl() });
  await client.connect();
  return client;
}

async function lock(client: PgClient, importId: string): Promise<void> {
  const [key1, key2] = usdaStagingLockKeys(importId);
  await client.query('SELECT pg_advisory_lock($1, $2)', [key1, key2]);
}

async function tryLock(client: PgClient, importId: string): Promise<boolean> {
  const [key1, key2] = usdaStagingLockKeys(importId);
  const result = await client.query<{ locked: boolean }>(
    'SELECT pg_try_advisory_lock($1, $2) AS locked',
    [key1, key2],
  );
  return result.rows[0]?.locked === true;
}

async function unlock(client: PgClient, importId: string): Promise<void> {
  const [key1, key2] = usdaStagingLockKeys(importId);
  await client.query('SELECT pg_advisory_unlock($1, $2)', [key1, key2]);
}

function signedInt32(hex: string): number {
  const value = Number.parseInt(hex, 16);
  if (!Number.isFinite(value)) {
    return 0;
  }
  return value > 0x7fffffff ? value - 0x1_0000_0000 : value;
}
