-- Staging is a workbench. After a successful translation the importer
-- deletes USDA staging rows and records when that happened.
-- The NutritionImport audit row stays, including the catalog row counts.

-- AlterTable
ALTER TABLE "NutritionImport" ADD COLUMN "stagingPurgedAt" TIMESTAMPTZ(6),
ADD COLUMN "foodCount" INTEGER,
ADD COLUMN "nutrientCount" INTEGER,
ADD COLUMN "portionCount" INTEGER,
ADD COLUMN "stagingRowCount" INTEGER;
