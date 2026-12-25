-- Core v2 Step 1: separate login credentials from User identity,
-- add explicit account state, and record creator/modifier attribution.
-- User.passwordHash stays as a nullable deprecated copy. User.active stays.

-- CreateEnum
CREATE TYPE "UserAccountState" AS ENUM ('IDENTITY_ONLY', 'LOGIN_ENABLED', 'LOGIN_SUSPENDED', 'DEACTIVATED', 'PENDING_DELETION');

-- CreateEnum
CREATE TYPE "AuthCredentialType" AS ENUM ('PASSWORD');

-- AlterTable
ALTER TABLE "User" ADD COLUMN "accountState" "UserAccountState" NOT NULL DEFAULT 'LOGIN_ENABLED';
ALTER TABLE "User" ADD COLUMN "metadata" JSONB;
ALTER TABLE "User" ALTER COLUMN "passwordHash" DROP NOT NULL;

-- CreateTable
CREATE TABLE "AuthCredential" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "userId" UUID NOT NULL,
    "type" "AuthCredentialType" NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "AuthCredential_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AuthCredential_userId_type_key" ON "AuthCredential"("userId", "type");

-- CreateIndex
CREATE INDEX "AuthCredential_userId_idx" ON "AuthCredential"("userId");

-- AddForeignKey
ALTER TABLE "AuthCredential" ADD CONSTRAINT "AuthCredential_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill one PASSWORD credential per existing user that has a hash.
INSERT INTO "AuthCredential" ("id", "userId", "type", "passwordHash", "createdAt", "updatedAt")
SELECT gen_random_uuid(), "id", 'PASSWORD', "passwordHash", "createdAt", CURRENT_TIMESTAMP
FROM "User"
WHERE "passwordHash" IS NOT NULL AND btrim("passwordHash") <> '';

-- Backfill account state from the current active flag and credential presence.
UPDATE "User"
SET "accountState" = CASE
    WHEN "active" = false THEN 'DEACTIVATED'::"UserAccountState"
    WHEN "passwordHash" IS NOT NULL AND btrim("passwordHash") <> '' THEN 'LOGIN_ENABLED'::"UserAccountState"
    ELSE 'IDENTITY_ONLY'::"UserAccountState"
END;

-- Attribution columns. Existing rows stay null until a later mutation.
ALTER TABLE "UserDataRecord" ADD COLUMN "updatedById" UUID;
ALTER TABLE "FileAsset" ADD COLUMN "updatedById" UUID;
ALTER TABLE "Food" ADD COLUMN "updatedById" UUID;
ALTER TABLE "Recipe" ADD COLUMN "updatedById" UUID;
ALTER TABLE "PantryLocation" ADD COLUMN "updatedById" UUID;
ALTER TABLE "PantryItem" ADD COLUMN "updatedById" UUID;
ALTER TABLE "MealSlot" ADD COLUMN "updatedById" UUID;
ALTER TABLE "MealPlanEntry" ADD COLUMN "updatedById" UUID;
ALTER TABLE "ShoppingList" ADD COLUMN "updatedById" UUID;
ALTER TABLE "ShoppingItem" ADD COLUMN "updatedById" UUID;
ALTER TABLE "SampleNote" ADD COLUMN "updatedById" UUID;
ALTER TABLE "FoodLogEntry" ADD COLUMN "createdById" UUID;
ALTER TABLE "FoodLogEntry" ADD COLUMN "updatedById" UUID;

-- Existing food log rows were created by the member named in userId.
UPDATE "FoodLogEntry" SET "createdById" = "userId" WHERE "createdById" IS NULL;

-- CreateIndex
CREATE INDEX "UserDataRecord_updatedById_idx" ON "UserDataRecord"("updatedById");
CREATE INDEX "FileAsset_updatedById_idx" ON "FileAsset"("updatedById");
CREATE INDEX "Food_updatedById_idx" ON "Food"("updatedById");
CREATE INDEX "Recipe_updatedById_idx" ON "Recipe"("updatedById");
CREATE INDEX "PantryLocation_updatedById_idx" ON "PantryLocation"("updatedById");
CREATE INDEX "PantryItem_updatedById_idx" ON "PantryItem"("updatedById");
CREATE INDEX "MealSlot_updatedById_idx" ON "MealSlot"("updatedById");
CREATE INDEX "MealPlanEntry_updatedById_idx" ON "MealPlanEntry"("updatedById");
CREATE INDEX "ShoppingList_updatedById_idx" ON "ShoppingList"("updatedById");
CREATE INDEX "ShoppingItem_updatedById_idx" ON "ShoppingItem"("updatedById");
CREATE INDEX "SampleNote_updatedById_idx" ON "SampleNote"("updatedById");
CREATE INDEX "FoodLogEntry_createdById_idx" ON "FoodLogEntry"("createdById");
CREATE INDEX "FoodLogEntry_updatedById_idx" ON "FoodLogEntry"("updatedById");

-- AddForeignKey. Core tables keep User foreign keys. Module tables store
-- the user id as a scalar, matching their existing createdById columns.
ALTER TABLE "UserDataRecord" ADD CONSTRAINT "UserDataRecord_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FileAsset" ADD CONSTRAINT "FileAsset_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Food" ADD CONSTRAINT "Food_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
