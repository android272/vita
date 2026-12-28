-- Optional last cooked timestamp. Existing recipes stay valid with a null value.

-- AlterTable
ALTER TABLE "Recipe" ADD COLUMN "lastCookedAt" TIMESTAMPTZ(6);
