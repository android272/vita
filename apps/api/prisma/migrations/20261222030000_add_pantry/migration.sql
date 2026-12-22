-- Pantry module. The pantry service owns these tables.
-- foodId is a public id. Catalog rows stay on Food.
-- Deleting a location is a soft delete in the service. These foreign keys
-- reject a hard delete that would drop stock or child locations.

-- CreateTable
CREATE TABLE "PantryLocation" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "parentId" UUID,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "PantryLocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PantryItem" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "foodId" UUID,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "quantity" DECIMAL(16,6) NOT NULL,
    "unit" TEXT NOT NULL,
    "expiresAt" DATE,
    "lowStockThreshold" DECIMAL(16,6),
    "categories" TEXT[] NOT NULL DEFAULT ARRAY['food']::TEXT[],
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "PantryItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PantryLocation_householdId_idx" ON "PantryLocation"("householdId");

-- CreateIndex
CREATE INDEX "PantryLocation_parentId_idx" ON "PantryLocation"("parentId");

-- CreateIndex
CREATE INDEX "PantryItem_householdId_nameKey_idx" ON "PantryItem"("householdId", "nameKey");

-- CreateIndex
CREATE INDEX "PantryItem_householdId_idx" ON "PantryItem"("householdId");

-- CreateIndex
CREATE INDEX "PantryItem_locationId_idx" ON "PantryItem"("locationId");

-- CreateIndex
CREATE INDEX "PantryItem_foodId_idx" ON "PantryItem"("foodId");

-- CreateIndex
CREATE INDEX "PantryItem_expiresAt_idx" ON "PantryItem"("expiresAt");

-- AddForeignKey
ALTER TABLE "PantryLocation" ADD CONSTRAINT "PantryLocation_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "PantryLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PantryItem" ADD CONSTRAINT "PantryItem_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "PantryLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Quantity cannot be stored below zero. The consume path checks first.
ALTER TABLE "PantryItem" ADD CONSTRAINT "PantryItem_quantity_nonnegative_check" CHECK ("quantity" >= 0);

ALTER TABLE "PantryItem" ADD CONSTRAINT "PantryItem_low_stock_nonnegative_check" CHECK ("lowStockThreshold" IS NULL OR "lowStockThreshold" >= 0);
