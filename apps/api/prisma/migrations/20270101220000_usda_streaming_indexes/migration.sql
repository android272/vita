-- CreateIndex
CREATE INDEX "UsdaFoodNutrient_importId_fdcId_idx" ON "UsdaFoodNutrient"("importId", "fdcId");

-- CreateIndex
CREATE INDEX "UsdaFoodPortion_importId_fdcId_idx" ON "UsdaFoodPortion"("importId", "fdcId");

-- CreateTable
CREATE TABLE "UsdaSkippedFood" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "fdcId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UsdaSkippedFood_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UsdaSkippedFood_importId_fdcId_key" ON "UsdaSkippedFood"("importId", "fdcId");

-- AddForeignKey
ALTER TABLE "UsdaSkippedFood" ADD CONSTRAINT "UsdaSkippedFood_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;
