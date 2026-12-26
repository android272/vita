-- Canonical nutrient display metadata. Existing code, name, and unit stay.
-- Defaults keep custom and previously imported rows valid.

CREATE TYPE "NutrientDisplayTier" AS ENUM ('core', 'vitamin_mineral', 'detailed');

ALTER TABLE "Nutrient"
  ADD COLUMN "displayTier" "NutrientDisplayTier" NOT NULL DEFAULT 'detailed',
  ADD COLUMN "parentCode" TEXT,
  ADD COLUMN "displayOrder" INTEGER NOT NULL DEFAULT 100000;

CREATE INDEX "Nutrient_displayOrder_idx" ON "Nutrient"("displayOrder");
CREATE INDEX "Nutrient_parentCode_idx" ON "Nutrient"("parentCode");

-- Normalize units already stored from USDA's all-caps spellings.
UPDATE "Nutrient" SET "unit" = 'kcal' WHERE "unit" IN ('KCAL', 'KCal');
UPDATE "Nutrient" SET "unit" = 'kJ' WHERE "unit" IN ('KJ', 'kj');
UPDATE "Nutrient" SET "unit" = 'g' WHERE "unit" = 'G';
UPDATE "Nutrient" SET "unit" = 'mg' WHERE "unit" = 'MG';
UPDATE "Nutrient" SET "unit" = 'mcg' WHERE "unit" IN ('UG', 'µg', 'MCG');
UPDATE "Nutrient" SET "unit" = 'IU' WHERE "unit" IN ('IU', 'iu');

-- Rename previously imported USDA numbers onto canonical codes when the
-- canonical code is still free. Re-import merges any leftover duplicates.
UPDATE "Nutrient" SET "code" = 'protein', "name" = 'Protein', "unit" = 'g', "displayTier" = 'core', "displayOrder" = 60 WHERE "code" = '203' AND NOT EXISTS (SELECT 1 FROM "Nutrient" AS other WHERE other."code" = 'protein');
UPDATE "Nutrient" SET "code" = 'total_fat', "name" = 'Total Fat', "unit" = 'g', "displayTier" = 'core', "displayOrder" = 20 WHERE "code" = '204' AND NOT EXISTS (SELECT 1 FROM "Nutrient" AS other WHERE other."code" = 'total_fat');
UPDATE "Nutrient" SET "code" = 'total_carbohydrates', "name" = 'Total Carbohydrates', "unit" = 'g', "displayTier" = 'core', "displayOrder" = 50 WHERE "code" = '205' AND NOT EXISTS (SELECT 1 FROM "Nutrient" AS other WHERE other."code" = 'total_carbohydrates');
UPDATE "Nutrient" SET "code" = 'dietary_fiber', "name" = 'Dietary Fiber', "unit" = 'g', "displayTier" = 'core', "parentCode" = 'total_carbohydrates', "displayOrder" = 51 WHERE "code" = '291' AND NOT EXISTS (SELECT 1 FROM "Nutrient" AS other WHERE other."code" = 'dietary_fiber');
UPDATE "Nutrient" SET "code" = 'total_sugars', "name" = 'Total Sugars', "unit" = 'g', "displayTier" = 'core', "parentCode" = 'total_carbohydrates', "displayOrder" = 52 WHERE "code" = '269' AND NOT EXISTS (SELECT 1 FROM "Nutrient" AS other WHERE other."code" = 'total_sugars');
UPDATE "Nutrient" SET "code" = 'added_sugars', "name" = 'Added Sugars', "unit" = 'g', "displayTier" = 'core', "parentCode" = 'total_sugars', "displayOrder" = 53 WHERE "code" = '539' AND NOT EXISTS (SELECT 1 FROM "Nutrient" AS other WHERE other."code" = 'added_sugars');
UPDATE "Nutrient" SET "code" = 'saturated_fat', "name" = 'Saturated Fat', "unit" = 'g', "displayTier" = 'core', "parentCode" = 'total_fat', "displayOrder" = 21 WHERE "code" = '606' AND NOT EXISTS (SELECT 1 FROM "Nutrient" AS other WHERE other."code" = 'saturated_fat');
UPDATE "Nutrient" SET "code" = 'trans_fat', "name" = 'Trans Fat', "unit" = 'g', "displayTier" = 'core', "parentCode" = 'total_fat', "displayOrder" = 22 WHERE "code" = '605' AND NOT EXISTS (SELECT 1 FROM "Nutrient" AS other WHERE other."code" = 'trans_fat');
UPDATE "Nutrient" SET "code" = 'cholesterol', "name" = 'Cholesterol', "unit" = 'mg', "displayTier" = 'core', "displayOrder" = 30 WHERE "code" = '601' AND NOT EXISTS (SELECT 1 FROM "Nutrient" AS other WHERE other."code" = 'cholesterol');
UPDATE "Nutrient" SET "code" = 'sodium', "name" = 'Sodium', "unit" = 'mg', "displayTier" = 'core', "displayOrder" = 40 WHERE "code" = '307' AND NOT EXISTS (SELECT 1 FROM "Nutrient" AS other WHERE other."code" = 'sodium');

-- Unify kilocalorie energy. Prefer the historical 208 row, then 957, then 958.
DO $$
DECLARE
  survivor UUID;
  extra UUID;
BEGIN
  SELECT id INTO survivor FROM "Nutrient" WHERE code = 'calories';
  IF survivor IS NULL THEN
    SELECT id INTO survivor FROM "Nutrient" WHERE code = '208';
  END IF;
  IF survivor IS NULL THEN
    SELECT id INTO survivor FROM "Nutrient" WHERE code = '957';
  END IF;
  IF survivor IS NULL THEN
    SELECT id INTO survivor FROM "Nutrient" WHERE code = '958';
  END IF;
  IF survivor IS NULL THEN
    RETURN;
  END IF;

  UPDATE "Nutrient"
  SET
    code = 'calories',
    name = 'Calories',
    unit = 'kcal',
    "displayTier" = 'core',
    "parentCode" = NULL,
    "displayOrder" = 10
  WHERE id = survivor;

  FOR extra IN
    SELECT id FROM "Nutrient" WHERE code IN ('208', '957', '958') AND id <> survivor
  LOOP
    UPDATE "FoodNutrient" AS source
    SET "nutrientId" = survivor
    WHERE source."nutrientId" = extra
      AND NOT EXISTS (
        SELECT 1
        FROM "FoodNutrient" AS kept
        WHERE kept."foodId" = source."foodId"
          AND kept."nutrientId" = survivor
      );
    DELETE FROM "FoodNutrient" WHERE "nutrientId" = extra;
    DELETE FROM "Nutrient" WHERE id = extra;
  END LOOP;
END $$;
