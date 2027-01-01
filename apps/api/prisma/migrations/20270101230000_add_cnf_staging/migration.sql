-- Canadian Nutrient File staging. Cells stay text in Health Canada's columns.
-- These tables are instance-wide: no householdId and no deletedAt.
-- The CNF translator writes Food, Nutrient, FoodNutrient, and FoodPortion.

-- CreateTable
CREATE TABLE "CnfFood" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "foodCode" TEXT NOT NULL,
    "foodDescriptionEn" TEXT NOT NULL,
    "foodDescriptionFr" TEXT,
    "alternateDescriptionEn" TEXT,
    "alternateDescriptionFr" TEXT,
    "foodSourceCode" TEXT,
    "usdaNdbCode" TEXT,
    "cnfFoodGroupCode" TEXT,
    "commentEn" TEXT,
    "commentFr" TEXT,
    "scientificName" TEXT,
    "foodLastUpdatedDate" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CnfFood_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CnfFoodGroup" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "foodGroupCode" TEXT NOT NULL,
    "descriptionEn" TEXT NOT NULL,
    "descriptionFr" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CnfFoodGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CnfNutrient" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "nutrientCode" TEXT NOT NULL,
    "nutrientSymbol" TEXT,
    "nutrientUnit" TEXT NOT NULL,
    "nutrientNameEn" TEXT NOT NULL,
    "nutrientNameFr" TEXT,
    "tagname" TEXT,
    "nutrientDecimals" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CnfNutrient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CnfNutrientAmount" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "foodCode" TEXT NOT NULL,
    "nutrientCode" TEXT NOT NULL,
    "nutrientAmount" TEXT,
    "stdError" TEXT,
    "observations" TEXT,
    "nutrientSourceCode" TEXT,
    "nutrientLastUpdatedDate" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CnfNutrientAmount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CnfMeasureWeightConversion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "foodCode" TEXT NOT NULL,
    "measureTypeCode" TEXT NOT NULL,
    "measureCode" TEXT NOT NULL,
    "measureWeightConversion" TEXT,
    "measureWeightConversionLastUpdatedDate" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CnfMeasureWeightConversion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CnfMeasureType" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "measureTypeCode" TEXT NOT NULL,
    "descriptionEn" TEXT NOT NULL,
    "descriptionFr" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CnfMeasureType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CnfMeasureName" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "measureCode" TEXT NOT NULL,
    "descriptionEn" TEXT NOT NULL,
    "descriptionFr" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CnfMeasureName_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CnfFood_importId_foodCode_key" ON "CnfFood"("importId", "foodCode");

-- CreateIndex
CREATE UNIQUE INDEX "CnfFoodGroup_importId_foodGroupCode_key" ON "CnfFoodGroup"("importId", "foodGroupCode");

-- CreateIndex
CREATE UNIQUE INDEX "CnfNutrient_importId_nutrientCode_key" ON "CnfNutrient"("importId", "nutrientCode");

-- CreateIndex
CREATE UNIQUE INDEX "CnfNutrientAmount_importId_foodCode_nutrientCode_key" ON "CnfNutrientAmount"("importId", "foodCode", "nutrientCode");

-- CreateIndex
CREATE UNIQUE INDEX "CnfMeasureWeightConversion_importId_foodCode_measureTypeCod_key" ON "CnfMeasureWeightConversion"("importId", "foodCode", "measureTypeCode", "measureCode");

-- CreateIndex
CREATE UNIQUE INDEX "CnfMeasureType_importId_measureTypeCode_key" ON "CnfMeasureType"("importId", "measureTypeCode");

-- CreateIndex
CREATE UNIQUE INDEX "CnfMeasureName_importId_measureCode_key" ON "CnfMeasureName"("importId", "measureCode");

-- AddForeignKey
ALTER TABLE "CnfFood" ADD CONSTRAINT "CnfFood_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CnfFoodGroup" ADD CONSTRAINT "CnfFoodGroup_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CnfNutrient" ADD CONSTRAINT "CnfNutrient_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CnfNutrientAmount" ADD CONSTRAINT "CnfNutrientAmount_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CnfMeasureWeightConversion" ADD CONSTRAINT "CnfMeasureWeightConversion_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CnfMeasureType" ADD CONSTRAINT "CnfMeasureType_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CnfMeasureName" ADD CONSTRAINT "CnfMeasureName_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;
