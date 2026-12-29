-- Record whether an import asked to keep raw staging rows.
-- Failed imports from before this change default to false, so the next
-- bulk import can purge the staging they left behind.
ALTER TABLE "NutritionImport" ADD COLUMN "keepStaging" BOOLEAN NOT NULL DEFAULT false;
