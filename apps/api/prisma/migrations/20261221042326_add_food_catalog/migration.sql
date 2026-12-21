-- CreateEnum
CREATE TYPE "FoodSource" AS ENUM ('USDA_FDC', 'VITA', 'USER');

-- CreateTable
CREATE TABLE "Food" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "source" "FoodSource" NOT NULL,
    "sourceId" TEXT NOT NULL,
    "category" TEXT,
    "brand" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),
    "createdById" UUID,

    CONSTRAINT "Food_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Nutrient" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Nutrient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FoodNutrient" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "foodId" UUID NOT NULL,
    "nutrientId" UUID NOT NULL,
    "amountPer100g" DECIMAL(16,6) NOT NULL,

    CONSTRAINT "FoodNutrient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FoodPortion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "foodId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "gramWeight" DECIMAL(16,6) NOT NULL,
    "volumeAmount" DECIMAL(16,6),
    "volumeUnit" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "FoodPortion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Food_householdId_idx" ON "Food"("householdId");

-- CreateIndex
CREATE INDEX "Food_deletedAt_idx" ON "Food"("deletedAt");

-- CreateIndex
CREATE INDEX "Food_createdById_idx" ON "Food"("createdById");

-- CreateIndex
CREATE INDEX "Food_source_idx" ON "Food"("source");

-- CreateIndex
CREATE UNIQUE INDEX "Food_source_sourceId_key" ON "Food"("source", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "Nutrient_code_key" ON "Nutrient"("code");

-- CreateIndex
CREATE INDEX "FoodNutrient_nutrientId_idx" ON "FoodNutrient"("nutrientId");

-- CreateIndex
CREATE UNIQUE INDEX "FoodNutrient_foodId_nutrientId_key" ON "FoodNutrient"("foodId", "nutrientId");

-- CreateIndex
CREATE INDEX "FoodPortion_foodId_idx" ON "FoodPortion"("foodId");

-- CreateIndex
CREATE UNIQUE INDEX "FoodPortion_foodId_position_key" ON "FoodPortion"("foodId", "position");

-- AddForeignKey
ALTER TABLE "Food" ADD CONSTRAINT "Food_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Food" ADD CONSTRAINT "Food_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodNutrient" ADD CONSTRAINT "FoodNutrient_foodId_fkey" FOREIGN KEY ("foodId") REFERENCES "Food"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodNutrient" ADD CONSTRAINT "FoodNutrient_nutrientId_fkey" FOREIGN KEY ("nutrientId") REFERENCES "Nutrient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodPortion" ADD CONSTRAINT "FoodPortion_foodId_fkey" FOREIGN KEY ("foodId") REFERENCES "Food"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- USER foods belong to one household. Imported foods are instance-wide and
-- are not soft-deleted. Prisma does not model these checks; keep them when a
-- later migrate dev proposes dropping them.
ALTER TABLE "Food" ADD CONSTRAINT "Food_source_household_check" CHECK (
  (
    "source" = 'USER'
    AND "householdId" IS NOT NULL
  )
  OR (
    "source" IN ('USDA_FDC', 'VITA')
    AND "householdId" IS NULL
    AND "deletedAt" IS NULL
  )
);

ALTER TABLE "FoodNutrient" ADD CONSTRAINT "FoodNutrient_amount_non_negative_check" CHECK (
  "amountPer100g" >= 0
);

ALTER TABLE "FoodPortion" ADD CONSTRAINT "FoodPortion_gram_weight_positive_check" CHECK (
  "gramWeight" > 0
);

ALTER TABLE "FoodPortion" ADD CONSTRAINT "FoodPortion_volume_pair_check" CHECK (
  (
    "volumeAmount" IS NULL
    AND "volumeUnit" IS NULL
  )
  OR (
    "volumeAmount" IS NOT NULL
    AND "volumeUnit" IS NOT NULL
    AND "volumeAmount" > 0
  )
);
