import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the database tests.',
  );
}

const apiRoot = fileURLToPath(new URL('../', import.meta.url));

/**
 * The committed SQL in apps/api/prisma/migrations is the pre-split history.
 * `prisma migrate deploy` applies that history on a fresh database and is a
 * no-op on a database that already has it. The folder schema must match both,
 * and the second deploy must not drop or rewrite a table.
 */
describe('Prisma schema folder', () => {
  let prisma: PrismaService;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('validates, matches the migrated database, and does not rewrite it', async () => {
    const validate = runPrisma(['validate']);
    expect(validate.status, validate.stderr).toBe(0);

    const before = await catalog(prisma);
    const deployed = runPrisma(['migrate', 'deploy']);
    expect(deployed.status, `${deployed.stdout}\n${deployed.stderr}`).toBe(0);
    const after = await catalog(prisma);
    expect(after).toEqual(before);

    const status = runPrisma(['migrate', 'status']);
    expect(status.status, `${status.stdout}\n${status.stderr}`).toBe(0);
    expect(`${status.stdout}\n${status.stderr}`).toContain(
      'Database schema is up to date',
    );

    const diff = runPrisma([
      'migrate',
      'diff',
      '--from-config-datasource',
      '--to-schema',
      'prisma/schema',
      '--exit-code',
      '--script',
    ]);
    expect(diff.status, `${diff.stdout}\n${diff.stderr}`).toBe(0);
    const sql = diff.stdout
      .split('\n')
      .filter((line) => {
        const trimmed = line.trim();
        return trimmed !== '' && !trimmed.startsWith('--');
      })
      .join('\n');
    expect(sql).toBe('');
  }, 60_000);
});

interface Catalog {
  columns: unknown[];
  indexes: unknown[];
  constraints: unknown[];
  migrations: unknown[];
}

async function catalog(prisma: PrismaService): Promise<Catalog> {
  const columns = await prisma.$queryRaw<unknown[]>`
    SELECT table_name, column_name, data_type, udt_name, is_nullable,
           column_default, ordinal_position
    FROM information_schema.columns
    WHERE table_schema = 'public'
    ORDER BY table_name, ordinal_position
  `;
  const indexes = await prisma.$queryRaw<unknown[]>`
    SELECT indexname, indexdef
    FROM pg_indexes
    WHERE schemaname = 'public'
    ORDER BY indexname
  `;
  const constraints = await prisma.$queryRaw<unknown[]>`
    SELECT conrelid::regclass::text AS table_name,
           conname,
           pg_get_constraintdef(oid) AS definition
    FROM pg_constraint
    WHERE connamespace = 'public'::regnamespace
    ORDER BY conname
  `;
  const migrations = await prisma.$queryRaw<unknown[]>`
    SELECT migration_name
    FROM "_prisma_migrations"
    WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
    ORDER BY migration_name
  `;
  return {
    columns: plain(columns),
    indexes: plain(indexes),
    constraints: plain(constraints),
    migrations: plain(migrations),
  };
}

function plain(value: unknown): unknown[] {
  return JSON.parse(JSON.stringify(value)) as unknown[];
}

function runPrisma(args: string[]): {
  status: number;
  stdout: string;
  stderr: string;
} {
  const result = spawnSync('pnpm', ['exec', 'prisma', ...args], {
    cwd: apiRoot,
    encoding: 'utf8',
    env: process.env,
  });
  if (result.error) {
    throw result.error;
  }
  return {
    status: result.status ?? 1,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}
