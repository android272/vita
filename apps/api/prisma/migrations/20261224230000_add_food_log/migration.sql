-- Food log module. The food-log service owns this table.
-- recipeId, foodId, and photoAssetId are public ids. Recipe, Food, and
-- FileAsset rows stay on their owners. Phase 1 has no privacy columns.

-- CreateTable
CREATE TABLE "FoodLogEntry" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "eatenAt" TIMESTAMPTZ(6) NOT NULL,
    "recipeId" UUID,
    "foodId" UUID,
    "title" TEXT,
    "servings" DECIMAL(16,6),
    "quantity" DECIMAL(16,6),
    "unit" TEXT,
    "photoAssetId" UUID,
    "note" TEXT,
    "nutritionSnapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "FoodLogEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FoodLogEntry_householdId_eatenAt_idx" ON "FoodLogEntry"("householdId", "eatenAt");

-- CreateIndex
CREATE INDEX "FoodLogEntry_householdId_userId_eatenAt_idx" ON "FoodLogEntry"("householdId", "userId", "eatenAt");

-- CreateIndex
CREATE INDEX "FoodLogEntry_recipeId_idx" ON "FoodLogEntry"("recipeId");

-- CreateIndex
CREATE INDEX "FoodLogEntry_foodId_idx" ON "FoodLogEntry"("foodId");

-- CreateIndex
CREATE INDEX "FoodLogEntry_photoAssetId_idx" ON "FoodLogEntry"("photoAssetId");
