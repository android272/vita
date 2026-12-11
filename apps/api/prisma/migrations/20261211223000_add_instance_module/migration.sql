-- CreateTable
CREATE TABLE "InstanceModule" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "moduleId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "InstanceModule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InstanceModule_moduleId_key" ON "InstanceModule"("moduleId");
