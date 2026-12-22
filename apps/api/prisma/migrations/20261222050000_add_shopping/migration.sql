-- Shopping module. The shopping service owns these tables.
-- foodId is a public id of a Core Food. Food rows stay on Food.
-- Visibility join rows cascade only if an item is hard-deleted.
-- Soft delete in the service leaves the item and its join rows in place.

-- CreateEnum
CREATE TYPE "ShoppingItemSource" AS ENUM ('MANUAL', 'MEAL_PLAN');

-- CreateEnum
CREATE TYPE "ShoppingVisibility" AS ENUM ('HOUSEHOLD', 'PRIVATE', 'SELECTED_USERS');

-- CreateEnum
CREATE TYPE "ShoppingStorePreferenceKind" AS ENUM ('FOOD', 'NAME', 'CATEGORY');

-- CreateTable
CREATE TABLE "ShoppingList" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "ShoppingList_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShoppingItem" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID NOT NULL,
    "listId" UUID NOT NULL,
    "foodId" UUID,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "quantity" DECIMAL(16,6),
    "unit" TEXT,
    "checked" BOOLEAN NOT NULL DEFAULT false,
    "checkedBy" UUID,
    "checkedAt" TIMESTAMPTZ(6),
    "source" "ShoppingItemSource" NOT NULL DEFAULT 'MANUAL',
    "sourceModule" TEXT NOT NULL DEFAULT 'shopping',
    "store" TEXT,
    "category" TEXT,
    "visibility" "ShoppingVisibility" NOT NULL DEFAULT 'HOUSEHOLD',
    "createdBy" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "ShoppingItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShoppingItemVisibleUser" (
    "itemId" UUID NOT NULL,
    "userId" UUID NOT NULL,

    CONSTRAINT "ShoppingItemVisibleUser_pkey" PRIMARY KEY ("itemId","userId")
);

-- CreateTable
CREATE TABLE "ShoppingStorePreference" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID NOT NULL,
    "kind" "ShoppingStorePreferenceKind" NOT NULL,
    "matchKey" TEXT NOT NULL,
    "store" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ShoppingStorePreference_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ShoppingList_householdId_idx" ON "ShoppingList"("householdId");

-- CreateIndex
CREATE INDEX "ShoppingItem_householdId_idx" ON "ShoppingItem"("householdId");

-- CreateIndex
CREATE INDEX "ShoppingItem_listId_idx" ON "ShoppingItem"("listId");

-- CreateIndex
CREATE INDEX "ShoppingItem_householdId_nameKey_idx" ON "ShoppingItem"("householdId", "nameKey");

-- CreateIndex
CREATE INDEX "ShoppingItem_foodId_idx" ON "ShoppingItem"("foodId");

-- CreateIndex
CREATE INDEX "ShoppingItem_householdId_store_idx" ON "ShoppingItem"("householdId", "store");

-- CreateIndex
CREATE INDEX "ShoppingItemVisibleUser_userId_idx" ON "ShoppingItemVisibleUser"("userId");

-- CreateIndex
CREATE INDEX "ShoppingStorePreference_householdId_idx" ON "ShoppingStorePreference"("householdId");

-- CreateIndex
CREATE UNIQUE INDEX "ShoppingStorePreference_householdId_kind_matchKey_key" ON "ShoppingStorePreference"("householdId", "kind", "matchKey");

-- AddForeignKey
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_listId_fkey" FOREIGN KEY ("listId") REFERENCES "ShoppingList"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingItemVisibleUser" ADD CONSTRAINT "ShoppingItemVisibleUser_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ShoppingItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
