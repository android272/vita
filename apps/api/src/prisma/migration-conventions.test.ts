import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const migrationsDir = fileURLToPath(
  new URL('../../prisma/migrations/', import.meta.url),
);

function migrationSql(): string {
  const directories = readdirSync(migrationsDir, {
    withFileTypes: true,
  }).filter((entry) => entry.isDirectory());
  const files = directories.map((entry) =>
    join(migrationsDir, entry.name, 'migration.sql'),
  );
  const existing = files.filter(
    (path) => statSync(path, { throwIfNoEntry: false })?.isFile() === true,
  );
  if (existing.length === 0) {
    throw new Error(`No Prisma migrations found in ${migrationsDir}.`);
  }
  return existing.map((path) => readFileSync(path, 'utf8')).join('\n');
}

describe('Prisma migrations', () => {
  it('locks the provider to PostgreSQL', () => {
    const lock = readFileSync(
      join(migrationsDir, 'migration_lock.toml'),
      'utf8',
    );
    expect(lock).toMatch(/provider\s*=\s*"postgresql"/);
  });

  it('applies the shared user-data conventions', () => {
    const sql = migrationSql();
    expect(sql).toMatch(/gen_random_uuid\(\)/);
    expect(sql).toContain('"createdAt" TIMESTAMPTZ(6)');
    expect(sql).toContain('"updatedAt" TIMESTAMPTZ(6)');
    expect(sql).toContain('"deletedAt" TIMESTAMPTZ(6)');
    expect(sql).toContain('"createdById" UUID');
    expect(sql).toContain('"metadata" JSONB');
  });

  it('stores module enablement as instance configuration', () => {
    const sql = readFileSync(
      join(
        migrationsDir,
        '20261211223000_add_instance_module',
        'migration.sql',
      ),
      'utf8',
    );
    expect(sql).toContain('CREATE TABLE "InstanceModule"');
    expect(sql).toContain('"id" UUID NOT NULL DEFAULT gen_random_uuid()');
    expect(sql).toContain('"moduleId" TEXT NOT NULL');
    expect(sql).toContain('"enabled" BOOLEAN NOT NULL');
    expect(sql).toContain('"createdAt" TIMESTAMPTZ(6)');
    expect(sql).toContain('"updatedAt" TIMESTAMPTZ(6)');
    expect(sql).not.toContain('"deletedAt"');
  });
});
