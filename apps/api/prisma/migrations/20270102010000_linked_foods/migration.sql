-- Linked foods combine imported catalog rows without changing the source foods.
-- Instance-wide: no householdId and no deletedAt.

ALTER TABLE "Food" ADD COLUMN "sourceDataset" TEXT;

CREATE TABLE "LinkedFood" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "LinkedFood_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LinkedFoodMember" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "linkedFoodId" UUID NOT NULL,
    "foodId" UUID NOT NULL,
    "source" "FoodSource" NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "LinkedFoodMember_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LinkedFoodNutrient" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "linkedFoodId" UUID NOT NULL,
    "nutrientId" UUID NOT NULL,
    "amountPer100g" DECIMAL(16,6) NOT NULL,
    "suppliedSource" "FoodSource" NOT NULL,
    "suppliedFoodId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "LinkedFoodNutrient_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LinkedFoodPortion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "linkedFoodId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "gramWeight" DECIMAL(16,6) NOT NULL,
    "volumeAmount" DECIMAL(16,6),
    "volumeUnit" TEXT,
    "suppliedSource" "FoodSource" NOT NULL,
    "suppliedFoodId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "LinkedFoodPortion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "LinkedFoodMember_foodId_key" ON "LinkedFoodMember"("foodId");
CREATE INDEX "LinkedFoodMember_linkedFoodId_idx" ON "LinkedFoodMember"("linkedFoodId");
CREATE INDEX "LinkedFoodMember_linkedFoodId_source_idx" ON "LinkedFoodMember"("linkedFoodId", "source");

CREATE UNIQUE INDEX "LinkedFoodNutrient_linkedFoodId_nutrientId_key" ON "LinkedFoodNutrient"("linkedFoodId", "nutrientId");
CREATE INDEX "LinkedFoodNutrient_nutrientId_idx" ON "LinkedFoodNutrient"("nutrientId");
CREATE INDEX "LinkedFoodNutrient_suppliedFoodId_idx" ON "LinkedFoodNutrient"("suppliedFoodId");

CREATE UNIQUE INDEX "LinkedFoodPortion_linkedFoodId_position_key" ON "LinkedFoodPortion"("linkedFoodId", "position");
CREATE INDEX "LinkedFoodPortion_linkedFoodId_idx" ON "LinkedFoodPortion"("linkedFoodId");
CREATE INDEX "LinkedFoodPortion_suppliedFoodId_idx" ON "LinkedFoodPortion"("suppliedFoodId");

ALTER TABLE "LinkedFoodMember" ADD CONSTRAINT "LinkedFoodMember_linkedFoodId_fkey" FOREIGN KEY ("linkedFoodId") REFERENCES "LinkedFood"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LinkedFoodMember" ADD CONSTRAINT "LinkedFoodMember_foodId_fkey" FOREIGN KEY ("foodId") REFERENCES "Food"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "LinkedFoodNutrient" ADD CONSTRAINT "LinkedFoodNutrient_linkedFoodId_fkey" FOREIGN KEY ("linkedFoodId") REFERENCES "LinkedFood"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LinkedFoodNutrient" ADD CONSTRAINT "LinkedFoodNutrient_nutrientId_fkey" FOREIGN KEY ("nutrientId") REFERENCES "Nutrient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LinkedFoodNutrient" ADD CONSTRAINT "LinkedFoodNutrient_suppliedFoodId_fkey" FOREIGN KEY ("suppliedFoodId") REFERENCES "Food"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "LinkedFoodPortion" ADD CONSTRAINT "LinkedFoodPortion_linkedFoodId_fkey" FOREIGN KEY ("linkedFoodId") REFERENCES "LinkedFood"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LinkedFoodPortion" ADD CONSTRAINT "LinkedFoodPortion_suppliedFoodId_fkey" FOREIGN KEY ("suppliedFoodId") REFERENCES "Food"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
