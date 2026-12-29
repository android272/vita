-- Staging is written in batches. LOADING marks an import whose staging
-- load has not finished, so the translator will refuse it.
ALTER TYPE "NutritionImportStatus" ADD VALUE 'LOADING';
