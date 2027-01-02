import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const migrationsDir = fileURLToPath(
  new URL('../../prisma/migrations/', import.meta.url),
);

function baselineSql(): string {
  const directories = readdirSync(migrationsDir, {
    withFileTypes: true,
  }).filter((entry) => entry.isDirectory());
  expect(directories.map((entry) => entry.name)).toEqual([
    '20270102070000_baseline',
  ]);
  return readFileSync(
    join(migrationsDir, '20270102070000_baseline', 'migration.sql'),
    'utf8',
  );
}

function schemaText(): string {
  const schemaDir = fileURLToPath(
    new URL('../../prisma/schema/', import.meta.url),
  );
  const schemaFiles = readdirSync(schemaDir)
    .filter((name) => name.endsWith('.prisma'))
    .sort((left, right) => left.localeCompare(right));
  if (schemaFiles.length === 0) {
    throw new Error(`No Prisma schema files found in ${schemaDir}.`);
  }
  return schemaFiles
    .map((name) => readFileSync(join(schemaDir, name), 'utf8'))
    .join('\n');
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
    const sql = baselineSql();
    expect(sql).toMatch(/gen_random_uuid\(\)/);
    expect(sql).toContain('"createdAt" TIMESTAMPTZ(6)');
    expect(sql).toContain('"updatedAt" TIMESTAMPTZ(6)');
    expect(sql).toContain('"deletedAt" TIMESTAMPTZ(6)');
    expect(sql).toContain('"createdById" UUID');
    expect(sql).toContain('"metadata" JSONB');
  });

  it('stores module enablement as instance configuration', () => {
    const sql = baselineSql();
    expect(sql).toContain('CREATE TABLE "InstanceModule"');
    expect(sql).toContain('"id" UUID NOT NULL DEFAULT gen_random_uuid()');
    expect(sql).toContain('"moduleId" TEXT NOT NULL');
    expect(sql).toContain('"enabled" BOOLEAN NOT NULL');
    expect(sql).toContain('"createdAt" TIMESTAMPTZ(6)');
    expect(sql).toContain('"updatedAt" TIMESTAMPTZ(6)');
    const block = modelBlock(schemaText(), 'InstanceModule');
    expect(block).not.toMatch(/^\s*deletedAt\s/m);
    expect(block).not.toMatch(/^\s*householdId\s/m);
  });

  it('adds accounts, households, memberships, and instance settings', () => {
    const sql = baselineSql();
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
    expect(sql).toContain('"passwordHash" TEXT');
    expect(sql).toContain('CREATE TABLE "AuthCredential"');
    expect(sql).toContain('"accountState"');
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
    expect(sql).toContain(
      'FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT',
    );
    const user = modelBlock(schemaText(), 'User');
    expect(user).toMatch(/passwordHash\s+String\?/);
    expect(user).not.toMatch(/^\s*householdId\s/m);
  });

  it('stores login sessions without the raw token', () => {
    const sql = baselineSql();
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
    expect(sql).not.toContain('"token" TEXT');
    const session = modelBlock(schemaText(), 'Session');
    expect(session).not.toMatch(/^\s*deletedAt\s/m);
  });

  it('stores per-dimension unit systems on instance modules', () => {
    const sql = baselineSql();
    expect(sql).toContain('"volumeUnitSystem" "UnitSystem"');
    expect(sql).toContain('"weightUnitSystem" "UnitSystem"');
    expect(sql).toContain('"lengthUnitSystem" "UnitSystem"');
    const block = modelBlock(schemaText(), 'InstanceModule');
    expect(block).toMatch(/volumeUnitSystem\s+UnitSystem\?/);
    expect(block).toMatch(/weightUnitSystem\s+UnitSystem\?/);
    expect(block).toMatch(/lengthUnitSystem\s+UnitSystem\?/);
    expect(block).not.toMatch(/^\s*deletedAt\s/m);
    expect(block).not.toMatch(/^\s*householdId\s/m);
  });

  it('keeps instance tables free of household and user ids', () => {
    const schema = schemaText();
    for (const name of [
      'InstanceSetting',
      'InstanceModule',
      'ModuleSetting',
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
      'DataSource',
      'ReferenceImport',
      'Nutrient',
      'ClassificationScheme',
      'ClassificationTerm',
      'EntityMatch',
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

  it('keeps the shared food catalog and its checks', () => {
    const sql = baselineSql();
    expect(sql).not.toContain('CREATE TABLE "Food"');
    expect(sql).not.toContain('CREATE TYPE "FoodSource"');
    expect(sql).toContain('CREATE TABLE "FoodProfile"');
    expect(sql).toContain('CREATE TABLE "Nutrient"');
    expect(sql).toContain('CREATE TABLE "FoodNutrient"');
    expect(sql).toContain('CREATE TABLE "FoodPortion"');
    expect(sql).toContain('"entityId" UUID NOT NULL');
    expect(sql).toContain('"foodCategory" TEXT');
    expect(sql).toContain('"amountPer100g" DECIMAL(16,6) NOT NULL');
    expect(sql).toContain('"gramWeight" DECIMAL(16,6) NOT NULL');
    expect(sql).toContain('"volumeAmount" DECIMAL(16,6)');
    expect(sql).toContain('"volumeUnit" TEXT');
    expect(sql).toContain(
      'CREATE UNIQUE INDEX "FoodNutrient_entityId_nutrientId_key" ON "FoodNutrient"("entityId", "nutrientId")',
    );
    expect(sql).toContain(
      'CREATE UNIQUE INDEX "SourceRecord_sourceCode_sourceRecordId_key"',
    );
    expect(sql).toContain('FoodNutrient_amount_non_negative_check');
    expect(sql).toContain('FoodPortion_gram_weight_positive_check');
    expect(sql).toContain('FoodPortion_volume_pair_check');
    expect(sql).toContain('ReferenceEntity_household_scope_check');
    expect(sql).toContain('"householdId" IS NULL');
    expect(sql).toContain(`'CNF'`);
    expect(sql).toContain(`'OPEN_FOOD_FACTS'`);
    expect(sql).toContain('"deletedAt" IS NULL');
  });

  it('adds nutrition staging without a household id', () => {
    const sql = baselineSql();
    expect(sql).not.toContain('CREATE TABLE "NutritionImport"');
    expect(sql).toContain('CREATE TABLE "ReferenceImport"');
    expect(sql).toContain('"datasetVersion" TEXT NOT NULL');
    expect(sql).toContain(
      '"translationStatus" "ReferenceImportStatus" NOT NULL',
    );
    expect(sql).toContain('"errorDetails" TEXT');
    expect(sql).toContain('"keepStaging" BOOLEAN NOT NULL DEFAULT false');
    expect(sql).toContain('CREATE TABLE "UsdaFood"');
    expect(sql).toContain('CREATE TABLE "UsdaNutrient"');
    expect(sql).toContain('CREATE TABLE "UsdaFoodNutrient"');
    expect(sql).toContain('CREATE TABLE "UsdaFoodPortion"');
    expect(sql).toContain('CREATE TABLE "UsdaMeasureUnit"');
    expect(sql).toContain('CREATE TABLE "UsdaFoodCategory"');
    expect(sql).toContain('CREATE TABLE "UsdaBrandedFood"');
    expect(sql).toContain('"fdcId" TEXT NOT NULL');
    expect(sql).toContain('CREATE TABLE "CnfFood"');
    expect(sql).toContain('CREATE TABLE "CnfNutrientAmount"');
    expect(sql).toContain('CREATE TABLE "CnfMeasureWeightConversion"');
    expect(sql).toContain('"foodCode" TEXT NOT NULL');
    expect(sql).toContain('ON DELETE CASCADE');
    const referenceImport = modelBlock(schemaText(), 'ReferenceImport');
    expect(referenceImport).not.toMatch(/^\s*householdId\s/m);
    expect(referenceImport).not.toMatch(/^\s*deletedAt\s/m);
    const usdaFood = modelBlock(schemaText(), 'UsdaFood');
    expect(usdaFood).not.toMatch(/^\s*householdId\s/m);
    expect(usdaFood).not.toMatch(/^\s*deletedAt\s/m);
  });

  it('stores Disabled, Locked, and Hidden as different models', () => {
    const schema = schemaText();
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

    const sql = baselineSql();
    expect(sql).toContain('CREATE TABLE "HouseholdSetting"');
    expect(sql).toContain('CREATE TABLE "ModuleSetting"');
    expect(sql).toContain('CREATE TABLE "UserSetting"');
    expect(sql).toContain('CREATE TABLE "UserModulePrivacy"');
    expect(sql).toContain('"locked" BOOLEAN NOT NULL DEFAULT false');
    expect(sql).toContain('"hidden" BOOLEAN NOT NULL DEFAULT false');
    expect(sql).not.toContain('"enabled" BOOLEAN NOT NULL DEFAULT false');
  });

  it('stores workspace state per user, module, and workspace key', () => {
    const workspace = modelBlock(schemaText(), 'WorkspaceState');
    expect(workspace).toMatch(/userId\s+String/);
    expect(workspace).toMatch(/moduleId\s+String/);
    expect(workspace).toMatch(/workspaceKey\s+String\s+@default\("default"\)/);
    expect(workspace).toMatch(/schemaVersion\s+Int/);
    expect(workspace).toMatch(/state\s+Json/);
    expect(workspace).toMatch(/@@unique\(\[userId, moduleId, workspaceKey\]\)/);
    expect(workspace).not.toMatch(/householdId/);
    expect(workspace).not.toMatch(/deletedAt/);

    const sql = baselineSql();
    expect(sql).toContain('CREATE TABLE "WorkspaceState"');
    expect(sql).toContain('"workspaceKey" TEXT NOT NULL DEFAULT \'default\'');
    expect(sql).toContain('"schemaVersion" INTEGER NOT NULL');
    expect(sql).toContain('"state" JSONB NOT NULL');
    expect(sql).toContain(
      'CREATE UNIQUE INDEX "WorkspaceState_userId_moduleId_workspaceKey_key"',
    );
  });

  it('stores append-only audit events without update or delete', () => {
    const sql = baselineSql();
    expect(sql).toContain('CREATE TABLE "AuditEvent"');
    expect(sql).toContain('"occurredAt" TIMESTAMPTZ(6)');
    expect(sql).toContain('audit_event_append_only');
    expect(sql).toContain('BEFORE UPDATE ON "AuditEvent"');
    expect(sql).toContain('BEFORE DELETE ON "AuditEvent"');
    const audit = modelBlock(schemaText(), 'AuditEvent');
    expect(audit).not.toMatch(/^\s*updatedAt\s/m);
    expect(audit).not.toMatch(/^\s*deletedAt\s/m);
  });

  it('adds Core v2 sharing grants and management relationships', () => {
    const sql = baselineSql();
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

  it('records kitchen household ownership and the Food Log Personal policy', () => {
    const sql = baselineSql();
    expect(sql).toContain(
      `CREATE TYPE "FoodLogExistingAccessPolicy" AS ENUM ('PERSONAL', 'HOUSEHOLD')`,
    );
    expect(sql).toContain('CREATE TABLE "FoodLogAccessMigration"');
    expect(sql).toContain(`INSERT INTO "FoodLogAccessMigration"`);
    expect(sql).toContain(`'PERSONAL'`);
    expect(sql).toContain('"privacyControllerUserId"');
    expect(sql).toContain(
      '"ownershipScope" "OwnershipScope" NOT NULL DEFAULT \'PERSONAL\'',
    );
  });

  it('stores canonical nutrient display metadata', () => {
    const sql = baselineSql();
    expect(sql).toContain(
      `CREATE TYPE "NutrientDisplayTier" AS ENUM ('core', 'vitamin_mineral', 'detailed')`,
    );
    expect(sql).toContain(
      '"displayTier" "NutrientDisplayTier" NOT NULL DEFAULT \'detailed\'',
    );
    expect(sql).toContain('"parentCode" TEXT');
    expect(sql).toContain('"displayOrder" INTEGER NOT NULL DEFAULT 100000');
    const nutrient = modelBlock(schemaText(), 'Nutrient');
    expect(nutrient).toMatch(/displayTier\s+NutrientDisplayTier/);
    expect(nutrient).toMatch(/parentCode\s+String\?/);
    expect(nutrient).toMatch(/displayOrder\s+Int/);
  });

  it('keeps food log photos personal to the entry user', () => {
    const fileAsset = modelBlock(schemaText(), 'FileAsset');
    expect(fileAsset).toMatch(/userId\s+String\?/);
    const foodLog = modelBlock(schemaText(), 'FoodLogEntry');
    expect(foodLog).toMatch(/photoAssetId\s+String\?/);
    expect(foodLog).toMatch(/userId\s+String/);
  });

  it('adds Core reference-data tables with string kinds and sources', () => {
    const sql = baselineSql();
    expect(sql).toContain('CREATE TABLE "DataSource"');
    expect(sql).toContain('CREATE TABLE "ReferenceImport"');
    expect(sql).toContain('CREATE TABLE "ReferenceEntity"');
    expect(sql).toContain('CREATE TABLE "SourceRecord"');
    expect(sql).toContain('CREATE TABLE "EntityIdentifier"');
    expect(sql).toContain('CREATE TABLE "EntityAlias"');
    expect(sql).toContain('CREATE TABLE "ClassificationScheme"');
    expect(sql).toContain('CREATE TABLE "ClassificationTerm"');
    expect(sql).toContain('CREATE TABLE "EntityClassification"');
    expect(sql).toContain('CREATE TABLE "EntityRelationship"');
    expect(sql).toContain('CREATE TABLE "EntityClaim"');
    expect(sql).toContain('CREATE TABLE "EntityMatch"');
    expect(sql).toContain('CREATE TABLE "EntityMatchMember"');
    expect(sql).toContain('CREATE TABLE "FoodProfile"');
    expect(sql).toContain('"entityKind" TEXT NOT NULL');
    expect(sql).toContain('"sourceCode" TEXT NOT NULL');
    expect(sql).toContain('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    expect(sql).toContain('CREATE TRIGGER reference_entity_search_vector');
    expect(sql).toContain('EntityClassification_unsourced_key');
    expect(sql).toContain('EntityMatchMember_confirmed_source_record_key');
    expect(sql).toContain(`INSERT INTO "DataSource"`);
    expect(sql).toContain(`'USDA_FDC'`);
    expect(sql).toContain(`'OPEN_FOOD_FACTS'`);
    expect(sql).not.toMatch(/CREATE TYPE "EntityKind"/);
    expect(sql).not.toMatch(/CREATE TYPE "DataSourceCode"/);
    const entity = modelBlock(schemaText(), 'ReferenceEntity');
    expect(entity).toMatch(/entityKind\s+String/);
    expect(entity).toMatch(/domain\s+String/);
    expect(entity).toMatch(/householdId\s+String\?/);
  });
});

function modelBlock(schema: string, name: string): string {
  const match = schema.match(new RegExp(`model ${name} \\{[\\s\\S]*?\\n\\}`));
  if (match?.[0] === undefined) {
    throw new Error(`Prisma model ${name} was not found.`);
  }
  return match[0];
}
