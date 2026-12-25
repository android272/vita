-- Core v2 Step 6: record-level Standard / Sensitive.
-- Users may raise sensitivity. They cannot lower a module mandatory level.
-- Field-level sensitivity is not introduced.

CREATE TYPE "RecordSensitivity" AS ENUM ('STANDARD', 'SENSITIVE');

ALTER TABLE "FileAsset" ADD COLUMN "sensitivity" "RecordSensitivity" NOT NULL DEFAULT 'STANDARD';
ALTER TABLE "FileAsset" ADD COLUMN "ownerModuleId" TEXT;
ALTER TABLE "FileAsset" ADD COLUMN "ownerResourceType" TEXT;
ALTER TABLE "FileAsset" ADD COLUMN "ownerResourceId" UUID;
CREATE INDEX "FileAsset_ownerResourceType_ownerResourceId_idx" ON "FileAsset"("ownerResourceType", "ownerResourceId");

ALTER TABLE "Recipe" ADD COLUMN "sensitivity" "RecordSensitivity" NOT NULL DEFAULT 'STANDARD';
ALTER TABLE "PantryItem" ADD COLUMN "sensitivity" "RecordSensitivity" NOT NULL DEFAULT 'STANDARD';
ALTER TABLE "MealPlanEntry" ADD COLUMN "sensitivity" "RecordSensitivity" NOT NULL DEFAULT 'STANDARD';
ALTER TABLE "ShoppingItem" ADD COLUMN "sensitivity" "RecordSensitivity" NOT NULL DEFAULT 'STANDARD';
ALTER TABLE "FoodLogEntry" ADD COLUMN "sensitivity" "RecordSensitivity" NOT NULL DEFAULT 'STANDARD';

ALTER TABLE "SampleNote" ADD COLUMN "ownershipScope" "OwnershipScope" NOT NULL DEFAULT 'HOUSEHOLD';
ALTER TABLE "SampleNote" ADD COLUMN "visibility" "HouseholdRecordVisibility" NOT NULL DEFAULT 'HOUSEHOLD';
ALTER TABLE "SampleNote" ADD COLUMN "privacyControllerUserId" UUID;
ALTER TABLE "SampleNote" ADD COLUMN "sensitivity" "RecordSensitivity" NOT NULL DEFAULT 'STANDARD';
UPDATE "SampleNote" SET "privacyControllerUserId" = "createdById" WHERE "privacyControllerUserId" IS NULL AND "createdById" IS NOT NULL;
CREATE INDEX "SampleNote_privacyControllerUserId_idx" ON "SampleNote"("privacyControllerUserId");
