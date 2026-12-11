-- CreateTable
CREATE TABLE "UserDataRecord" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),
    "createdById" UUID,
    "metadata" JSONB,
    "label" TEXT NOT NULL,

    CONSTRAINT "UserDataRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UserDataRecord_deletedAt_idx" ON "UserDataRecord"("deletedAt");

-- CreateIndex
CREATE INDEX "UserDataRecord_createdById_idx" ON "UserDataRecord"("createdById");
