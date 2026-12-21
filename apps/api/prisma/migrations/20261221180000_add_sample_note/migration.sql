-- Sample module notes. The sample module owns this table.
-- fileAssetId is a public id. Bytes stay on FileAsset.

-- CreateTable
CREATE TABLE "SampleNote" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "fileAssetId" UUID,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "SampleNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SampleNote_householdId_idx" ON "SampleNote"("householdId");
