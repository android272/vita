-- CNF and OPEN_FOOD_FACTS are instance-wide imported foods, like USDA_FDC
-- and VITA: householdId is null and deletedAt is forbidden. Existing USER,
-- USDA_FDC, and VITA rows keep the same constraint behavior.
ALTER TABLE "Food" DROP CONSTRAINT "Food_source_household_check";

ALTER TABLE "Food" ADD CONSTRAINT "Food_source_household_check" CHECK (
  (
    "source" = 'USER'
    AND "householdId" IS NOT NULL
  )
  OR (
    "source" IN ('USDA_FDC', 'VITA', 'CNF', 'OPEN_FOOD_FACTS')
    AND "householdId" IS NULL
    AND "deletedAt" IS NULL
  )
);
