-- Privacy controller rows belong to a household. Deleting the household
-- removes those rows so existing test cleanup can drop the household.
ALTER TABLE "RecordPrivacyController" DROP CONSTRAINT "RecordPrivacyController_householdId_fkey";
ALTER TABLE "RecordPrivacyController" ADD CONSTRAINT "RecordPrivacyController_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RecordPrivacyController" DROP CONSTRAINT "RecordPrivacyController_privacyControllerUserId_fkey";
ALTER TABLE "RecordPrivacyController" ADD CONSTRAINT "RecordPrivacyController_privacyControllerUserId_fkey" FOREIGN KEY ("privacyControllerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AccessGrant" DROP CONSTRAINT "AccessGrant_householdId_fkey";
ALTER TABLE "AccessGrant" ADD CONSTRAINT "AccessGrant_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Core v2 Step 5: Kitchen household ownership, optional per-record privacy,
-- Food Log Personal defaults, and a recorded migration for existing entries.
--
-- Default policy for existing Food Log rows: PERSONAL, owned by userId.
-- To preserve Phase 1 household-visible access instead, see
-- docs/food-log-migration.md (reverse / alternate policy).

-- CreateEnum
CREATE TYPE "FoodLogExistingAccessPolicy" AS ENUM ('PERSONAL', 'HOUSEHOLD');

-- CreateTable
CREATE TABLE "FoodLogAccessMigration" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "policy" "FoodLogExistingAccessPolicy" NOT NULL,
    "cutoffAt" TIMESTAMPTZ(6) NOT NULL,
    "appliedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT NOT NULL,

    CONSTRAINT "FoodLogAccessMigration_pkey" PRIMARY KEY ("id")
);

-- Kitchen household ownership. Existing rows become HOUSEHOLD.
ALTER TABLE "Recipe" ADD COLUMN "ownershipScope" "OwnershipScope" NOT NULL DEFAULT 'HOUSEHOLD';
ALTER TABLE "Recipe" ADD COLUMN "visibility" "HouseholdRecordVisibility" NOT NULL DEFAULT 'HOUSEHOLD';
ALTER TABLE "Recipe" ADD COLUMN "privacyControllerUserId" UUID;
UPDATE "Recipe" SET "privacyControllerUserId" = "createdById" WHERE "privacyControllerUserId" IS NULL AND "createdById" IS NOT NULL;
CREATE INDEX "Recipe_privacyControllerUserId_idx" ON "Recipe"("privacyControllerUserId");

ALTER TABLE "PantryLocation" ADD COLUMN "ownershipScope" "OwnershipScope" NOT NULL DEFAULT 'HOUSEHOLD';

ALTER TABLE "PantryItem" ADD COLUMN "ownershipScope" "OwnershipScope" NOT NULL DEFAULT 'HOUSEHOLD';
ALTER TABLE "PantryItem" ADD COLUMN "visibility" "HouseholdRecordVisibility" NOT NULL DEFAULT 'HOUSEHOLD';
ALTER TABLE "PantryItem" ADD COLUMN "privacyControllerUserId" UUID;
UPDATE "PantryItem" SET "privacyControllerUserId" = "createdById" WHERE "privacyControllerUserId" IS NULL AND "createdById" IS NOT NULL;
CREATE INDEX "PantryItem_privacyControllerUserId_idx" ON "PantryItem"("privacyControllerUserId");

ALTER TABLE "MealSlot" ADD COLUMN "ownershipScope" "OwnershipScope" NOT NULL DEFAULT 'HOUSEHOLD';

ALTER TABLE "MealPlanEntry" ADD COLUMN "ownershipScope" "OwnershipScope" NOT NULL DEFAULT 'HOUSEHOLD';
ALTER TABLE "MealPlanEntry" ADD COLUMN "visibility" "HouseholdRecordVisibility" NOT NULL DEFAULT 'HOUSEHOLD';
ALTER TABLE "MealPlanEntry" ADD COLUMN "privacyControllerUserId" UUID;
UPDATE "MealPlanEntry" SET "privacyControllerUserId" = "createdById" WHERE "privacyControllerUserId" IS NULL AND "createdById" IS NOT NULL;
CREATE INDEX "MealPlanEntry_privacyControllerUserId_idx" ON "MealPlanEntry"("privacyControllerUserId");

ALTER TABLE "ShoppingList" ADD COLUMN "ownershipScope" "OwnershipScope" NOT NULL DEFAULT 'HOUSEHOLD';

ALTER TABLE "ShoppingItem" ADD COLUMN "ownershipScope" "OwnershipScope" NOT NULL DEFAULT 'HOUSEHOLD';
ALTER TABLE "ShoppingItem" ADD COLUMN "privacyControllerUserId" UUID;
UPDATE "ShoppingItem" SET "privacyControllerUserId" = "createdBy" WHERE "privacyControllerUserId" IS NULL;
CREATE INDEX "ShoppingItem_privacyControllerUserId_idx" ON "ShoppingItem"("privacyControllerUserId");

-- Food Log Personal ownership. New rows default to PERSONAL.
ALTER TABLE "FoodLogEntry" ADD COLUMN "ownershipScope" "OwnershipScope" NOT NULL DEFAULT 'PERSONAL';
CREATE INDEX "FoodLogEntry_ownershipScope_idx" ON "FoodLogEntry"("ownershipScope");

-- Existing entries: transition to Personal (owned by the subject userId).
-- Alternate policy HOUSEHOLD is documented in docs/food-log-migration.md.
UPDATE "FoodLogEntry" SET "ownershipScope" = 'PERSONAL';

INSERT INTO "FoodLogAccessMigration" ("id", "policy", "cutoffAt", "appliedAt", "notes")
VALUES (
  gen_random_uuid(),
  'PERSONAL',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP,
  'Existing Food Log entries transitioned to Personal ownership of userId. New entries are Personal. Reverse or switch to HOUSEHOLD with the statements in docs/food-log-migration.md.'
);

-- Seed privacy-controller rows for existing shopping items so Core v2
-- authorization can load visibility independently of createdBy.
INSERT INTO "RecordPrivacyController" (
  "id",
  "householdId",
  "moduleId",
  "resourceType",
  "resourceId",
  "privacyControllerUserId",
  "visibility",
  "createdById",
  "updatedById",
  "createdAt",
  "updatedAt"
)
SELECT
  gen_random_uuid(),
  item."householdId",
  'shopping',
  'shopping-item',
  item."id"::text,
  COALESCE(item."privacyControllerUserId", item."createdBy"),
  item."visibility"::text::"HouseholdRecordVisibility",
  item."createdBy",
  item."createdBy",
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "ShoppingItem" AS item
WHERE item."deletedAt" IS NULL
  AND NOT EXISTS (
    SELECT 1
    FROM "RecordPrivacyController" AS privacy
    WHERE privacy."moduleId" = 'shopping'
      AND privacy."resourceType" = 'shopping-item'
      AND privacy."resourceId" = item."id"::text
      AND privacy."deletedAt" IS NULL
  );

INSERT INTO "RecordPrivacySelectedUser" ("id", "privacyId", "userId", "createdAt", "updatedAt")
SELECT
  gen_random_uuid(),
  privacy."id",
  visible."userId",
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "ShoppingItemVisibleUser" AS visible
JOIN "RecordPrivacyController" AS privacy
  ON privacy."moduleId" = 'shopping'
 AND privacy."resourceType" = 'shopping-item'
 AND privacy."resourceId" = visible."itemId"::text
 AND privacy."deletedAt" IS NULL
WHERE NOT EXISTS (
  SELECT 1
  FROM "RecordPrivacySelectedUser" AS existing
  WHERE existing."privacyId" = privacy."id"
    AND existing."userId" = visible."userId"
);
