-- Nutrition source staging and the import record.
-- USDA tables store bulk CSV cells as text, in that source's columns.
-- They are instance-wide reference data: no householdId and no deletedAt.
-- The USDA translator writes Food, Nutrient, FoodNutrient, and FoodPortion.

-- CreateEnum
CREATE TYPE "NutritionImportSource" AS ENUM ('USDA_FDC');

-- CreateEnum
CREATE TYPE "NutritionImportStatus" AS ENUM ('LOADED', 'SUCCEEDED', 'FAILED');

-- CreateTable
CREATE TABLE "NutritionImport" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "source" "NutritionImportSource" NOT NULL,
    "datasetVersion" TEXT NOT NULL,
    "loadedAt" TIMESTAMPTZ(6) NOT NULL,
    "translationStatus" "NutritionImportStatus" NOT NULL,
    "translatedAt" TIMESTAMPTZ(6),
    "errorMessage" TEXT,
    "errorDetails" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "NutritionImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsdaFood" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "fdcId" TEXT NOT NULL,
    "dataType" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "foodCategoryId" TEXT,
    "publicationDate" TEXT,
    "marketCountry" TEXT,
    "tradeChannel" TEXT,
    "microbeData" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UsdaFood_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsdaNutrient" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "usdaId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unitName" TEXT NOT NULL,
    "nutrientNbr" TEXT,
    "rank" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UsdaNutrient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsdaFoodNutrient" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "usdaId" TEXT NOT NULL,
    "fdcId" TEXT NOT NULL,
    "nutrientId" TEXT NOT NULL,
    "amount" TEXT,
    "dataPoints" TEXT,
    "derivationId" TEXT,
    "min" TEXT,
    "max" TEXT,
    "median" TEXT,
    "footnote" TEXT,
    "minYearAcquired" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UsdaFoodNutrient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsdaFoodPortion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "usdaId" TEXT NOT NULL,
    "fdcId" TEXT NOT NULL,
    "seqNum" TEXT,
    "amount" TEXT,
    "measureUnitId" TEXT,
    "portionDescription" TEXT,
    "modifier" TEXT,
    "gramWeight" TEXT,
    "dataPoints" TEXT,
    "footnote" TEXT,
    "minYearAcquired" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UsdaFoodPortion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsdaMeasureUnit" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "usdaId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UsdaMeasureUnit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsdaFoodCategory" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "usdaId" TEXT NOT NULL,
    "code" TEXT,
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UsdaFoodCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsdaBrandedFood" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "fdcId" TEXT NOT NULL,
    "brandOwner" TEXT,
    "brandName" TEXT,
    "subbrandName" TEXT,
    "gtinUpc" TEXT,
    "ingredients" TEXT,
    "notASignificantSourceOf" TEXT,
    "servingSize" TEXT,
    "servingSizeUnit" TEXT,
    "householdServingFulltext" TEXT,
    "brandedFoodCategory" TEXT,
    "dataSource" TEXT,
    "packageWeight" TEXT,
    "modifiedDate" TEXT,
    "availableDate" TEXT,
    "marketCountry" TEXT,
    "discontinuedDate" TEXT,
    "preparationStateCode" TEXT,
    "tradeChannel" TEXT,
    "shortDescription" TEXT,
    "materialCode" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UsdaBrandedFood_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UsdaFood_importId_fdcId_key" ON "UsdaFood"("importId", "fdcId");

-- CreateIndex
CREATE UNIQUE INDEX "UsdaNutrient_importId_usdaId_key" ON "UsdaNutrient"("importId", "usdaId");

-- CreateIndex
CREATE UNIQUE INDEX "UsdaFoodNutrient_importId_usdaId_key" ON "UsdaFoodNutrient"("importId", "usdaId");

-- CreateIndex
CREATE UNIQUE INDEX "UsdaFoodPortion_importId_usdaId_key" ON "UsdaFoodPortion"("importId", "usdaId");

-- CreateIndex
CREATE UNIQUE INDEX "UsdaMeasureUnit_importId_usdaId_key" ON "UsdaMeasureUnit"("importId", "usdaId");

-- CreateIndex
CREATE UNIQUE INDEX "UsdaFoodCategory_importId_usdaId_key" ON "UsdaFoodCategory"("importId", "usdaId");

-- CreateIndex
CREATE UNIQUE INDEX "UsdaBrandedFood_importId_fdcId_key" ON "UsdaBrandedFood"("importId", "fdcId");

-- AddForeignKey
ALTER TABLE "UsdaFood" ADD CONSTRAINT "UsdaFood_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsdaNutrient" ADD CONSTRAINT "UsdaNutrient_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsdaFoodNutrient" ADD CONSTRAINT "UsdaFoodNutrient_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsdaFoodPortion" ADD CONSTRAINT "UsdaFoodPortion_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsdaMeasureUnit" ADD CONSTRAINT "UsdaMeasureUnit_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsdaFoodCategory" ADD CONSTRAINT "UsdaFoodCategory_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsdaBrandedFood" ADD CONSTRAINT "UsdaBrandedFood_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;
