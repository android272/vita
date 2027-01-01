-- PostgreSQL cannot use a newly added enum value in the same transaction
-- that adds it. This migration only adds the values. The Food check
-- constraint is updated in the next migration.
ALTER TYPE "FoodSource" ADD VALUE 'CNF';
ALTER TYPE "FoodSource" ADD VALUE 'OPEN_FOOD_FACTS';
ALTER TYPE "NutritionImportSource" ADD VALUE 'CNF';
ALTER TYPE "NutritionImportSource" ADD VALUE 'OPEN_FOOD_FACTS';
