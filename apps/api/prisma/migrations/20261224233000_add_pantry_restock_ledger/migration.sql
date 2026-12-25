-- Pantry module. Idempotent shopping restock ledger.
-- Shopping does not write these tables. Pantry records each purchased or
-- unpurchased eventId and the stock change that event applied.

-- CreateTable
CREATE TABLE "PantryRestockEvent" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID NOT NULL,
    "eventName" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "shoppingItemId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PantryRestockEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PantryRestockAddition" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID NOT NULL,
    "purchaseEventId" TEXT NOT NULL,
    "shoppingItemId" UUID NOT NULL,
    "pantryItemId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "quantityAdded" DECIMAL(16,6) NOT NULL,
    "unit" TEXT NOT NULL,
    "createdItem" BOOLEAN NOT NULL,
    "reversedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "PantryRestockAddition_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PantryRestockEvent_eventName_eventId_key" ON "PantryRestockEvent"("eventName", "eventId");

-- CreateIndex
CREATE INDEX "PantryRestockEvent_householdId_shoppingItemId_idx" ON "PantryRestockEvent"("householdId", "shoppingItemId");

-- CreateIndex
CREATE UNIQUE INDEX "PantryRestockAddition_purchaseEventId_key" ON "PantryRestockAddition"("purchaseEventId");

-- CreateIndex
CREATE INDEX "PantryRestockAddition_householdId_shoppingItemId_idx" ON "PantryRestockAddition"("householdId", "shoppingItemId");

-- CreateIndex
CREATE INDEX "PantryRestockAddition_pantryItemId_idx" ON "PantryRestockAddition"("pantryItemId");
