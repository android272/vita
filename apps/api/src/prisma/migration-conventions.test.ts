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

  it('adds accounts, households, memberships, and instance settings', () => {
    const sql = readFileSync(
      join(
        migrationsDir,
        '20261218160000_add_user_household_and_instance_settings',
        'migration.sql',
      ),
      'utf8',
    );
    expect(sql).toContain(`CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'MEMBER')`);
    expect(sql).toContain(
      `CREATE TYPE "HouseholdRole" AS ENUM ('ADMIN', 'MEMBER')`,
    );
    expect(sql).not.toContain('HouseholdSingleton');
    expect(sql).toContain('CREATE TABLE "User"');
    expect(sql).toContain('"email" TEXT');
    expect(sql).toContain('"username" TEXT');
    expect(sql).toContain('"displayName" TEXT NOT NULL');
    expect(sql).toContain('"role" "UserRole" NOT NULL');
    expect(sql).toContain('"active" BOOLEAN NOT NULL DEFAULT true');
    expect(sql).toContain('"passwordHash" TEXT NOT NULL');
    const identity = readFileSync(
      join(
        migrationsDir,
        '20261225050000_identity_credentials_and_attribution',
        'migration.sql',
      ),
      'utf8',
    );
    expect(identity).toContain('CREATE TABLE "AuthCredential"');
    expect(identity).toContain('INSERT INTO "AuthCredential"');
    expect(identity).toContain('ALTER COLUMN "passwordHash" DROP NOT NULL');
    expect(identity).toContain('"accountState"');
    expect(identity).toContain(
      'UPDATE "FoodLogEntry" SET "createdById" = "userId"',
    );
    expect(sql).toContain('CREATE UNIQUE INDEX "User_email_key"');
    expect(sql).toContain('CREATE UNIQUE INDEX "User_username_key"');
    expect(sql).toContain('CREATE TABLE "Household"');
    expect(sql).not.toContain('"singleton"');
    expect(sql).toContain('CREATE TABLE "HouseholdMember"');
    expect(sql).toContain('"userId" UUID NOT NULL');
    expect(sql).toContain('"householdId" UUID NOT NULL');
    expect(sql).toContain('"role" "HouseholdRole" NOT NULL');
    expect(sql).toContain(
      'CREATE UNIQUE INDEX "HouseholdMember_userId_householdId_key" ON "HouseholdMember"("userId", "householdId")',
    );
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

  it('stores login sessions without the raw token', () => {
    const sql = readFileSync(
      join(migrationsDir, '20261218183000_add_session', 'migration.sql'),
      'utf8',
    );
    expect(sql).toContain('CREATE TABLE "Session"');
    expect(sql).toContain('"tokenHash" TEXT NOT NULL');
    expect(sql).toContain('"householdId" UUID');
    expect(sql).toContain('"expiresAt" TIMESTAMPTZ(6) NOT NULL');
    expect(sql).toContain('"revokedAt" TIMESTAMPTZ(6)');
    expect(sql).toContain('CREATE UNIQUE INDEX "Session_tokenHash_key"');
    expect(sql).toContain(
      'FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT',
    );
    expect(sql).toContain(
      'FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT',
    );
    expect(sql).not.toContain('"deletedAt"');
    expect(sql).not.toContain('"token" TEXT');
  });

  it('backfills per-dimension unit systems from the existing preset', () => {
    const sql = readFileSync(
      join(
        migrationsDir,
        '20261219193000_add_dimension_unit_systems',
        'migration.sql',
      ),
      'utf8',
    );
    expect(sql).toContain('volumeUnitSystem');
    expect(sql).toContain('weightUnitSystem');
    expect(sql).toContain('lengthUnitSystem');
    expect(sql).toContain(`existing."key" = 'unitSystem'`);
    expect(sql).toContain('ADD COLUMN "volumeUnitSystem" "UnitSystem"');
    expect(sql).toContain('ADD COLUMN "weightUnitSystem" "UnitSystem"');
    expect(sql).toContain('ADD COLUMN "lengthUnitSystem" "UnitSystem"');
    expect(sql).toContain('"volumeUnitSystem" = "unitSystem"');
    expect(sql).not.toContain('"deletedAt"');
    expect(sql).not.toContain('householdId');
  });

  it('keeps instance tables free of household and user ids', () => {
    const schemaDir = fileURLToPath(
      new URL('../../prisma/schema/', import.meta.url),
    );
    const schemaFiles = readdirSync(schemaDir)
      .filter((name) => name.endsWith('.prisma'))
      .sort((left, right) => left.localeCompare(right));
    if (schemaFiles.length === 0) {
      throw new Error(`No Prisma schema files found in ${schemaDir}.`);
    }
    const schema = schemaFiles
      .map((name) => readFileSync(join(schemaDir, name), 'utf8'))
      .join('\n');
    for (const name of [
      'InstanceSetting',
      'InstanceModule',
      'ModuleSetting',
      'NutritionImport',
      'UsdaFood',
      'UsdaNutrient',
      'UsdaFoodNutrient',
      'UsdaFoodPortion',
      'UsdaMeasureUnit',
      'UsdaFoodCategory',
      'UsdaBrandedFood',
      'CnfFood',
      'CnfFoodGroup',
      'CnfNutrient',
      'CnfNutrientAmount',
      'CnfMeasureWeightConversion',
      'CnfMeasureType',
      'CnfMeasureName',
    ]) {
      const block = modelBlock(schema, name);
      expect(block).not.toMatch(/^\s*householdId\s/m);
      expect(block).not.toMatch(/^\s*userId\s/m);
    }
    const membership = modelBlock(schema, 'HouseholdMember');
    expect(membership).toMatch(/^\s*userId\s/m);
    expect(membership).toMatch(/^\s*householdId\s/m);
    expect(membership).toMatch(/@@unique\(\[userId, householdId\]\)/);
    const user = modelBlock(schema, 'User');
    expect(user).not.toMatch(/^\s*householdId\s/m);
  });

  it('adds the shared food catalog in one migration', () => {
    const sql = readFileSync(
      join(migrationsDir, '20261221042326_add_food_catalog', 'migration.sql'),
      'utf8',
    );
    expect(sql).toContain(
      `CREATE TYPE "FoodSource" AS ENUM ('USDA_FDC', 'VITA', 'USER')`,
    );
    expect(sql).toContain('CREATE TABLE "Food"');
    expect(sql).toContain('CREATE TABLE "Nutrient"');
    expect(sql).toContain('CREATE TABLE "FoodNutrient"');
    expect(sql).toContain('CREATE TABLE "FoodPortion"');
    expect(sql).toContain('"householdId" UUID');
    expect(sql).toContain('"category" TEXT');
    expect(sql).toContain('"amountPer100g" DECIMAL(16,6) NOT NULL');
    expect(sql).toContain('"gramWeight" DECIMAL(16,6) NOT NULL');
    expect(sql).toContain('"volumeAmount" DECIMAL(16,6)');
    expect(sql).toContain('"volumeUnit" TEXT');
    expect(sql).toContain(
      'CREATE UNIQUE INDEX "Food_source_sourceId_key" ON "Food"("source", "sourceId")',
    );
    expect(sql).toContain('Food_source_household_check');
    expect(sql).toContain('"source" = \'USER\'');
    expect(sql).toContain('"householdId" IS NULL');
    expect(sql).toContain('FoodPortion_volume_pair_check');
  });

  it('adds nutrition staging without a household id', () => {
    const sql = readFileSync(
      join(
        migrationsDir,
        '20261221210000_add_nutrition_staging',
        'migration.sql',
      ),
      'utf8',
    );
    expect(sql).toContain(
      `CREATE TYPE "NutritionImportSource" AS ENUM ('USDA_FDC')`,
    );
    expect(sql).toContain(
      `CREATE TYPE "NutritionImportStatus" AS ENUM ('LOADED', 'SUCCEEDED', 'FAILED')`,
    );
    expect(sql).toContain('CREATE TABLE "NutritionImport"');
    expect(sql).toContain('"datasetVersion" TEXT NOT NULL');
    expect(sql).toContain(
      '"translationStatus" "NutritionImportStatus" NOT NULL',
    );
    expect(sql).toContain('"errorDetails" TEXT');
    expect(sql).toContain('CREATE TABLE "UsdaFood"');
    expect(sql).toContain('CREATE TABLE "UsdaNutrient"');
    expect(sql).toContain('CREATE TABLE "UsdaFoodNutrient"');
    expect(sql).toContain('CREATE TABLE "UsdaFoodPortion"');
    expect(sql).toContain('CREATE TABLE "UsdaMeasureUnit"');
    expect(sql).toContain('CREATE TABLE "UsdaFoodCategory"');
    expect(sql).toContain('CREATE TABLE "UsdaBrandedFood"');
    expect(sql).toContain('"fdcId" TEXT NOT NULL');
    expect(sql).not.toContain('"householdId"');
    expect(sql).not.toContain('"deletedAt"');
    expect(sql).toContain('ON DELETE CASCADE');
  });

  it('marks an unfinished USDA staging load as LOADING', () => {
    const sql = readFileSync(
      join(
        migrationsDir,
        '20261229140000_nutrition_import_loading',
        'migration.sql',
      ),
      'utf8',
    );
    expect(sql).toContain(
      `ALTER TYPE "NutritionImportStatus" ADD VALUE 'LOADING'`,
    );
  });

  it('adds CNF and Open Food Facts as imported nutrition sources', () => {
    const added = readFileSync(
      join(
        migrationsDir,
        '20270101021000_add_cnf_and_open_food_facts_sources',
        'migration.sql',
      ),
      'utf8',
    );
    expect(added).toContain(`ALTER TYPE "FoodSource" ADD VALUE 'CNF'`);
    expect(added).toContain(
      `ALTER TYPE "FoodSource" ADD VALUE 'OPEN_FOOD_FACTS'`,
    );
    expect(added).toContain(
      `ALTER TYPE "NutritionImportSource" ADD VALUE 'CNF'`,
    );
    expect(added).toContain(
      `ALTER TYPE "NutritionImportSource" ADD VALUE 'OPEN_FOOD_FACTS'`,
    );
    expect(added).not.toContain('Food_source_household_check');

    const check = readFileSync(
      join(
        migrationsDir,
        '20270101021100_food_source_household_check_imported_sources',
        'migration.sql',
      ),
      'utf8',
    );
    expect(check).toContain('Food_source_household_check');
    expect(check).toContain(`'CNF'`);
    expect(check).toContain(`'OPEN_FOOD_FACTS'`);
    expect(check).toContain(`"source" = 'USER'`);
    expect(check).toContain('"householdId" IS NULL');
    expect(check).toContain('"deletedAt" IS NULL');
  });

  it('adds CNF staging tables without a household id', () => {
    const sql = readFileSync(
      join(migrationsDir, '20270101230000_add_cnf_staging', 'migration.sql'),
      'utf8',
    );
    expect(sql).toContain('CREATE TABLE "CnfFood"');
    expect(sql).toContain('CREATE TABLE "CnfNutrientAmount"');
    expect(sql).toContain('CREATE TABLE "CnfMeasureWeightConversion"');
    expect(sql).toContain('"foodCode" TEXT NOT NULL');
    expect(sql).toContain('ON DELETE CASCADE');
    expect(sql).not.toContain('"householdId"');
    expect(sql).not.toContain('"deletedAt"');
  });

  it('records whether a nutrition import asked to keep staging', () => {
    const sql = readFileSync(
      join(
        migrationsDir,
        '20261229150000_nutrition_import_keep_staging',
        'migration.sql',
      ),
      'utf8',
    );
    expect(sql).toContain(
      'ADD COLUMN "keepStaging" BOOLEAN NOT NULL DEFAULT false',
    );
  });

  it('stores Disabled, Locked, and Hidden as different models', () => {
    const schemaDir = fileURLToPath(
      new URL('../../prisma/schema/', import.meta.url),
    );
    const schema = readdirSync(schemaDir)
      .filter((name) => name.endsWith('.prisma'))
      .map((name) => readFileSync(join(schemaDir, name), 'utf8'))
      .join('\n');
    const disabled = modelBlock(schema, 'InstanceModule');
    expect(disabled).toMatch(/enabled\s+Boolean/);
    expect(disabled).not.toMatch(/^\s*locked\s/m);
    expect(disabled).not.toMatch(/^\s*hidden\s/m);

    const privacy = modelBlock(schema, 'UserModulePrivacy');
    expect(privacy).toMatch(/locked\s+Boolean/);
    expect(privacy).toMatch(/hidden\s+Boolean/);
    expect(privacy).not.toMatch(/^\s*enabled\s/m);
    expect(privacy).toMatch(/^\s*userId\s/m);
    expect(privacy).toMatch(/^\s*householdId\s/m);
    expect(privacy).toMatch(/^\s*moduleId\s/m);

    const household = modelBlock(schema, 'HouseholdSetting');
    expect(household).toMatch(/^\s*householdId\s/m);
    expect(household).not.toMatch(/^\s*userId\s/m);
    expect(household).not.toMatch(/^\s*deletedAt\s/m);

    const sql = readFileSync(
      join(
        migrationsDir,
        '20261221070000_add_settings_and_module_privacy',
        'migration.sql',
      ),
      'utf8',
    );
    expect(sql).toContain('CREATE TABLE "HouseholdSetting"');
    expect(sql).toContain('CREATE TABLE "ModuleSetting"');
    expect(sql).toContain('CREATE TABLE "UserSetting"');
    expect(sql).toContain('CREATE TABLE "UserModulePrivacy"');
    expect(sql).toContain('"locked" BOOLEAN NOT NULL DEFAULT false');
    expect(sql).toContain('"hidden" BOOLEAN NOT NULL DEFAULT false');
    expect(sql).not.toContain('"enabled" BOOLEAN');
  });

  it('stores workspace state per user, module, and workspace key', () => {
    const schemaDir = fileURLToPath(
      new URL('../../prisma/schema/', import.meta.url),
    );
    const schema = readdirSync(schemaDir)
      .filter((name) => name.endsWith('.prisma'))
      .map((name) => readFileSync(join(schemaDir, name), 'utf8'))
      .join('\n');
    const workspace = modelBlock(schema, 'WorkspaceState');
    expect(workspace).toMatch(/userId\s+String/);
    expect(workspace).toMatch(/moduleId\s+String/);
    expect(workspace).toMatch(/workspaceKey\s+String\s+@default\("default"\)/);
    expect(workspace).toMatch(/schemaVersion\s+Int/);
    expect(workspace).toMatch(/state\s+Json/);
    expect(workspace).toMatch(/@@unique\(\[userId, moduleId, workspaceKey\]\)/);
    expect(workspace).not.toMatch(/householdId/);
    expect(workspace).not.toMatch(/deletedAt/);

    const sql = readFileSync(
      join(
        migrationsDir,
        '20261221120000_add_workspace_state',
        'migration.sql',
      ),
      'utf8',
    );
    expect(sql).toContain('CREATE TABLE "WorkspaceState"');
    expect(sql).toContain('"workspaceKey" TEXT NOT NULL DEFAULT \'default\'');
    expect(sql).toContain('"schemaVersion" INTEGER NOT NULL');
    expect(sql).toContain('"state" JSONB NOT NULL');
    expect(sql).toContain(
      'CREATE UNIQUE INDEX "WorkspaceState_userId_moduleId_workspaceKey_key"',
    );
  });

  it('stores append-only audit events without update or delete', () => {
    const sql = readFileSync(
      join(migrationsDir, '20261225110000_add_audit_event', 'migration.sql'),
      'utf8',
    );
    expect(sql).toContain('CREATE TABLE "AuditEvent"');
    expect(sql).toContain('"occurredAt" TIMESTAMPTZ(6)');
    expect(sql).toContain('audit_event_append_only');
    expect(sql).toContain('BEFORE UPDATE ON "AuditEvent"');
    expect(sql).toContain('BEFORE DELETE ON "AuditEvent"');
    expect(sql).not.toContain('"updatedAt"');
    expect(sql).not.toContain('"deletedAt"');
  });

  it('adds Core v2 sharing grants and management relationships', () => {
    const sql = readFileSync(
      join(
        migrationsDir,
        '20261225130000_authorization_v2_grants',
        'migration.sql',
      ),
      'utf8',
    );
    expect(sql).toContain(
      `CREATE TYPE "OwnershipScope" AS ENUM ('PERSONAL', 'HOUSEHOLD')`,
    );
    expect(sql).toContain('CREATE TABLE "AccessGrant"');
    expect(sql).toContain('CREATE TABLE "ManagementRelationship"');
    expect(sql).toContain('CREATE TABLE "ManagementModuleGrant"');
    expect(sql).toContain('"managerUserId" UUID NOT NULL');
    expect(sql).toContain('"subjectUserId" UUID NOT NULL');
    expect(sql).toContain('"grantedById" UUID NOT NULL');
    expect(sql).toContain('"revokedAt" TIMESTAMPTZ(6)');
    expect(sql).not.toContain('COLLABORATIVE');
  });

  it('records kitchen household ownership and the Food Log Personal migration', () => {
    const sql = readFileSync(
      join(
        migrationsDir,
        '20261225140000_kitchen_ownership_privacy',
        'migration.sql',
      ),
      'utf8',
    );
    expect(sql).toContain(
      `CREATE TYPE "FoodLogExistingAccessPolicy" AS ENUM ('PERSONAL', 'HOUSEHOLD')`,
    );
    expect(sql).toContain('CREATE TABLE "FoodLogAccessMigration"');
    expect(sql).toContain(
      `UPDATE "FoodLogEntry" SET "ownershipScope" = 'PERSONAL'`,
    );
    expect(sql).toContain(`'PERSONAL'`);
    expect(sql).toContain('"privacyControllerUserId"');
  });

  it('adds canonical nutrient display metadata without dropping existing columns', () => {
    const sql = readFileSync(
      join(migrationsDir, '20261225220000_nutrient_taxonomy', 'migration.sql'),
      'utf8',
    );
    expect(sql).toContain(
      `CREATE TYPE "NutrientDisplayTier" AS ENUM ('core', 'vitamin_mineral', 'detailed')`,
    );
    expect(sql).toContain('ADD COLUMN "displayTier"');
    expect(sql).toContain('ADD COLUMN "parentCode"');
    expect(sql).toContain('ADD COLUMN "displayOrder"');
    expect(sql).toContain(`code = 'calories'`);
  });

  it('makes existing food log photos personal to the entry user', () => {
    const sql = readFileSync(
      join(
        migrationsDir,
        '20261225120000_food_log_photos_personal',
        'migration.sql',
      ),
      'utf8',
    );
    expect(sql).toContain('UPDATE "FileAsset"');
    expect(sql).toContain('FROM "FoodLogEntry"');
    expect(sql).toContain('entry."photoAssetId" = asset.id');
    expect(sql).toContain('entry."userId"');
  });
});

function modelBlock(schema: string, name: string): string {
  const match = schema.match(new RegExp(`model ${name} \\{[\\s\\S]*?\\n\\}`));
  if (match?.[0] === undefined) {
    throw new Error(`Prisma model ${name} was not found.`);
  }
  return match[0];
}
