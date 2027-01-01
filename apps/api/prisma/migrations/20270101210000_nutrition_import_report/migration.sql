-- Store a small versioned summary of each nutrition import.
-- Older rows stay null. The report is not a copy of staging.
ALTER TABLE "NutritionImport" ADD COLUMN "report" JSONB;
