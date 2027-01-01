-- Resume checkpoints for nutrition imports.
-- These columns store phase, cursor, counts, options, and file fingerprints.
-- They do not store raw source rows.
ALTER TABLE "NutritionImport" ADD COLUMN "checkpointPhase" TEXT;
ALTER TABLE "NutritionImport" ADD COLUMN "checkpointFile" TEXT;
ALTER TABLE "NutritionImport" ADD COLUMN "checkpointOrdinal" INTEGER;
ALTER TABLE "NutritionImport" ADD COLUMN "checkpointCounts" JSONB;
ALTER TABLE "NutritionImport" ADD COLUMN "checkpointOptions" JSONB;
ALTER TABLE "NutritionImport" ADD COLUMN "checkpointFiles" JSONB;
ALTER TABLE "NutritionImport" ADD COLUMN "checkpointUpdatedAt" TIMESTAMPTZ(6);
ALTER TABLE "NutritionImport" ADD COLUMN "resumeExpiresAt" TIMESTAMPTZ(6);
ALTER TABLE "NutritionImport" ADD COLUMN "resumeSupersededAt" TIMESTAMPTZ(6);
