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

  it('adds accounts, one household, and instance settings', () => {
    const sql = readFileSync(
      join(
        migrationsDir,
        '20261218160000_add_user_household_and_instance_settings',
        'migration.sql',
      ),
      'utf8',
    );
    expect(sql).toContain(`CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'MEMBER')`);
    expect(sql).toContain(`CREATE TYPE "HouseholdSingleton" AS ENUM ('ONLY')`);
    expect(sql).toContain('CREATE TABLE "User"');
    expect(sql).toContain('"email" TEXT');
    expect(sql).toContain('"username" TEXT');
    expect(sql).toContain('"displayName" TEXT NOT NULL');
    expect(sql).toContain('"role" "UserRole" NOT NULL');
    expect(sql).toContain('"active" BOOLEAN NOT NULL DEFAULT true');
    expect(sql).toContain('"passwordHash" TEXT NOT NULL');
    expect(sql).toContain('CREATE UNIQUE INDEX "User_email_key"');
    expect(sql).toContain('CREATE UNIQUE INDEX "User_username_key"');
    expect(sql).toContain('CREATE TABLE "Household"');
    expect(sql).toContain(
      `"singleton" "HouseholdSingleton" NOT NULL DEFAULT 'ONLY'`,
    );
    expect(sql).toContain('CREATE UNIQUE INDEX "Household_singleton_key"');
    expect(sql).toContain('CREATE TABLE "InstanceSetting"');
    expect(sql).toContain('"key" TEXT NOT NULL');
    expect(sql).toContain('"value" JSONB NOT NULL');
    expect(sql).toContain('CREATE UNIQUE INDEX "InstanceSetting_key_key"');
    expect(sql).not.toContain('"deletedAt"');
    expect(sql).toContain('UPDATE "UserDataRecord"');
    expect(sql).toContain(
      'FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT',
    );
  });

  it('does not scope shared rows with a user id or a household id', () => {
    const schema = readFileSync(
      fileURLToPath(new URL('../../prisma/schema.prisma', import.meta.url)),
      'utf8',
    );
    expect(schema).not.toMatch(/\buserId\b/);
    expect(schema).not.toMatch(/\bhouseholdId\b/);
  });
});
