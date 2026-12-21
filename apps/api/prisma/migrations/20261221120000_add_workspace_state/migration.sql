-- Per-user workspace UI state. Phase 1 uses workspaceKey 'default'.
-- A later named workspace is another key in this table.

-- CreateTable
CREATE TABLE "WorkspaceState" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "userId" UUID NOT NULL,
    "moduleId" TEXT NOT NULL,
    "workspaceKey" TEXT NOT NULL DEFAULT 'default',
    "schemaVersion" INTEGER NOT NULL,
    "state" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "WorkspaceState_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceState_userId_moduleId_workspaceKey_key" ON "WorkspaceState"("userId", "moduleId", "workspaceKey");

-- AddForeignKey
ALTER TABLE "WorkspaceState" ADD CONSTRAINT "WorkspaceState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
