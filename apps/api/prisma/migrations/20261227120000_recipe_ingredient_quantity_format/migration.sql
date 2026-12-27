-- Preserve fraction vs decimal ingredient amounts.
-- Existing rows stay decimal, using the stored quantity.

-- CreateEnum
CREATE TYPE "RecipeQuantityFormat" AS ENUM ('FRACTION', 'DECIMAL');

-- AlterTable
ALTER TABLE "RecipeIngredient"
  ADD COLUMN "quantityDisplay" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "quantityFormat" "RecipeQuantityFormat" NOT NULL DEFAULT 'DECIMAL',
  ADD COLUMN "quantityNumerator" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "quantityDenominator" BIGINT NOT NULL DEFAULT 1;

UPDATE "RecipeIngredient"
SET
  "quantityDisplay" = CASE
    WHEN "quantity" = trunc("quantity") THEN trunc("quantity")::bigint::text
    ELSE rtrim(rtrim("quantity"::text, '0'), '.')
  END,
  "quantityFormat" = 'DECIMAL',
  "quantityNumerator" = ("quantity" * 1000000)::bigint,
  "quantityDenominator" = 1000000;
