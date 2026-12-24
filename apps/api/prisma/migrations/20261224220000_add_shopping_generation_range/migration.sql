-- Shopping module. Meal-plan generation records the inclusive date range
-- on each generated shopping line so a repeat call for the same list and
-- range can stay idempotent without reading another module's tables.

-- AlterTable
ALTER TABLE "ShoppingItem" ADD COLUMN "generationStart" DATE,
ADD COLUMN "generationEnd" DATE;

-- CreateIndex
CREATE INDEX "ShoppingItem_listId_generationStart_generationEnd_idx" ON "ShoppingItem"("listId", "generationStart", "generationEnd");
