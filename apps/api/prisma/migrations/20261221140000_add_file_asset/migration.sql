-- Photos and other uploads. Bytes stay on the uploads volume.
-- The row stores a server-generated storage key, never the file bytes.
-- Prisma does not model the checks below. Keep them when a later
-- migrate dev proposes dropping them.

-- CreateEnum
CREATE TYPE "FileAssetStatus" AS ENUM ('PENDING', 'READY');

-- CreateTable
CREATE TABLE "FileAsset" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID NOT NULL,
    "userId" UUID,
    "storageKey" TEXT NOT NULL,
    "thumbnailKey" TEXT,
    "mimeType" TEXT,
    "byteSize" INTEGER,
    "checksum" TEXT,
    "status" "FileAssetStatus" NOT NULL DEFAULT 'PENDING',
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "FileAsset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FileAsset_storageKey_key" ON "FileAsset"("storageKey");

-- CreateIndex
CREATE UNIQUE INDEX "FileAsset_thumbnailKey_key" ON "FileAsset"("thumbnailKey");

-- CreateIndex
CREATE INDEX "FileAsset_householdId_idx" ON "FileAsset"("householdId");

-- CreateIndex
CREATE INDEX "FileAsset_userId_idx" ON "FileAsset"("userId");

-- CreateIndex
CREATE INDEX "FileAsset_deletedAt_idx" ON "FileAsset"("deletedAt");

-- CreateIndex
CREATE INDEX "FileAsset_createdById_idx" ON "FileAsset"("createdById");

-- AddForeignKey
ALTER TABLE "FileAsset" ADD CONSTRAINT "FileAsset_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FileAsset" ADD CONSTRAINT "FileAsset_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FileAsset" ADD CONSTRAINT "FileAsset_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Keys are relative paths the server generated. Reject traversal and absolute paths.
ALTER TABLE "FileAsset" ADD CONSTRAINT "FileAsset_storage_key_check" CHECK (
  "storageKey" !~ '\.\.'
  AND "storageKey" !~ '^/'
  AND "storageKey" !~ '\\'
  AND (
    "thumbnailKey" IS NULL
    OR (
      "thumbnailKey" !~ '\.\.'
      AND "thumbnailKey" !~ '^/'
      AND "thumbnailKey" !~ '\\'
    )
  )
);

-- A pending row has no bytes. A ready row has the original and a thumbnail.
-- 10485760 is 10 MiB, the same limit the FileAsset service enforces.
ALTER TABLE "FileAsset" ADD CONSTRAINT "FileAsset_status_check" CHECK (
  (
    "status" = 'PENDING'
    AND "mimeType" IS NULL
    AND "byteSize" IS NULL
    AND "checksum" IS NULL
    AND "thumbnailKey" IS NULL
  )
  OR (
    "status" = 'READY'
    AND "mimeType" IN ('image/jpeg', 'image/png', 'image/webp')
    AND "byteSize" IS NOT NULL
    AND "byteSize" > 0
    AND "byteSize" <= 10485760
    AND "checksum" ~ '^[0-9a-f]{64}$'
    AND "thumbnailKey" IS NOT NULL
  )
);
