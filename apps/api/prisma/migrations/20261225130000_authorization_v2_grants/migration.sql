-- Core v2 Step 4: ownership scopes, sharing grants, management
-- relationships, privacy controllers, and recorded restriction /
-- guardianship rows. Precedence between those last two is still open.

-- CreateEnum
CREATE TYPE "OwnershipScope" AS ENUM ('PERSONAL', 'HOUSEHOLD');

-- CreateEnum
CREATE TYPE "AccessGrantEffect" AS ENUM ('ALLOW', 'DENY');

-- CreateEnum
CREATE TYPE "ManagementRelationshipStatus" AS ENUM ('ACTIVE', 'PENDING_REVIEW', 'REVOKED');

-- CreateEnum
CREATE TYPE "HouseholdRecordVisibility" AS ENUM ('HOUSEHOLD', 'PRIVATE', 'SELECTED_USERS');

-- CreateTable
CREATE TABLE "AccessGrant" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID,
    "grantorUserId" UUID NOT NULL,
    "granteeUserId" UUID NOT NULL,
    "ownerUserId" UUID,
    "ownershipScope" "OwnershipScope" NOT NULL,
    "moduleId" TEXT NOT NULL,
    "resourceType" TEXT,
    "resourceId" TEXT,
    "profileId" TEXT NOT NULL,
    "permissions" TEXT[],
    "effect" "AccessGrantEffect" NOT NULL DEFAULT 'ALLOW',
    "canDelegate" BOOLEAN NOT NULL DEFAULT false,
    "createdById" UUID,
    "updatedById" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),
    "revokedAt" TIMESTAMPTZ(6),
    "metadata" JSONB,

    CONSTRAINT "AccessGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ManagementRelationship" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "managerUserId" UUID NOT NULL,
    "subjectUserId" UUID NOT NULL,
    "status" "ManagementRelationshipStatus" NOT NULL DEFAULT 'ACTIVE',
    "grantedById" UUID NOT NULL,
    "canDelegate" BOOLEAN NOT NULL DEFAULT false,
    "reviewRequired" BOOLEAN NOT NULL DEFAULT false,
    "createdById" UUID,
    "updatedById" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),
    "revokedAt" TIMESTAMPTZ(6),
    "metadata" JSONB,

    CONSTRAINT "ManagementRelationship_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ManagementModuleGrant" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "relationshipId" UUID NOT NULL,
    "moduleId" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "permissions" TEXT[],
    "canDelegate" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ManagementModuleGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecordPrivacyController" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID NOT NULL,
    "moduleId" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "privacyControllerUserId" UUID NOT NULL,
    "visibility" "HouseholdRecordVisibility" NOT NULL DEFAULT 'HOUSEHOLD',
    "createdById" UUID,
    "updatedById" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),
    "metadata" JSONB,

    CONSTRAINT "RecordPrivacyController_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecordPrivacySelectedUser" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "privacyId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "RecordPrivacySelectedUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubjectRestriction" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "subjectUserId" UUID NOT NULL,
    "moduleId" TEXT,
    "kind" TEXT NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),
    "metadata" JSONB,

    CONSTRAINT "SubjectRestriction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GuardianshipArrangement" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "guardianUserId" UUID NOT NULL,
    "subjectUserId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),
    "metadata" JSONB,

    CONSTRAINT "GuardianshipArrangement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuthorizationConflict" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "subjectUserId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "AuthorizationConflict_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AccessGrant_granteeUserId_moduleId_idx" ON "AccessGrant"("granteeUserId", "moduleId");

-- CreateIndex
CREATE INDEX "AccessGrant_ownerUserId_idx" ON "AccessGrant"("ownerUserId");

-- CreateIndex
CREATE INDEX "AccessGrant_householdId_idx" ON "AccessGrant"("householdId");

-- CreateIndex
CREATE INDEX "AccessGrant_resourceType_resourceId_idx" ON "AccessGrant"("resourceType", "resourceId");

-- CreateIndex
CREATE INDEX "AccessGrant_deletedAt_idx" ON "AccessGrant"("deletedAt");

-- CreateIndex
CREATE INDEX "AccessGrant_revokedAt_idx" ON "AccessGrant"("revokedAt");

-- CreateIndex
CREATE INDEX "ManagementRelationship_managerUserId_status_idx" ON "ManagementRelationship"("managerUserId", "status");

-- CreateIndex
CREATE INDEX "ManagementRelationship_subjectUserId_status_idx" ON "ManagementRelationship"("subjectUserId", "status");

-- CreateIndex
CREATE INDEX "ManagementRelationship_grantedById_idx" ON "ManagementRelationship"("grantedById");

-- CreateIndex
CREATE INDEX "ManagementRelationship_deletedAt_idx" ON "ManagementRelationship"("deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ManagementModuleGrant_relationshipId_moduleId_key" ON "ManagementModuleGrant"("relationshipId", "moduleId");

-- CreateIndex
CREATE INDEX "ManagementModuleGrant_moduleId_idx" ON "ManagementModuleGrant"("moduleId");

-- CreateIndex
CREATE UNIQUE INDEX "RecordPrivacyController_moduleId_resourceType_resourceId_key" ON "RecordPrivacyController"("moduleId", "resourceType", "resourceId");

-- CreateIndex
CREATE INDEX "RecordPrivacyController_householdId_idx" ON "RecordPrivacyController"("householdId");

-- CreateIndex
CREATE INDEX "RecordPrivacyController_privacyControllerUserId_idx" ON "RecordPrivacyController"("privacyControllerUserId");

-- CreateIndex
CREATE INDEX "RecordPrivacyController_deletedAt_idx" ON "RecordPrivacyController"("deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "RecordPrivacySelectedUser_privacyId_userId_key" ON "RecordPrivacySelectedUser"("privacyId", "userId");

-- CreateIndex
CREATE INDEX "RecordPrivacySelectedUser_userId_idx" ON "RecordPrivacySelectedUser"("userId");

-- CreateIndex
CREATE INDEX "SubjectRestriction_subjectUserId_idx" ON "SubjectRestriction"("subjectUserId");

-- CreateIndex
CREATE INDEX "SubjectRestriction_deletedAt_idx" ON "SubjectRestriction"("deletedAt");

-- CreateIndex
CREATE INDEX "GuardianshipArrangement_guardianUserId_idx" ON "GuardianshipArrangement"("guardianUserId");

-- CreateIndex
CREATE INDEX "GuardianshipArrangement_subjectUserId_idx" ON "GuardianshipArrangement"("subjectUserId");

-- CreateIndex
CREATE INDEX "GuardianshipArrangement_deletedAt_idx" ON "GuardianshipArrangement"("deletedAt");

-- CreateIndex
CREATE INDEX "AuthorizationConflict_subjectUserId_idx" ON "AuthorizationConflict"("subjectUserId");

-- AddForeignKey
ALTER TABLE "AccessGrant" ADD CONSTRAINT "AccessGrant_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessGrant" ADD CONSTRAINT "AccessGrant_grantorUserId_fkey" FOREIGN KEY ("grantorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessGrant" ADD CONSTRAINT "AccessGrant_granteeUserId_fkey" FOREIGN KEY ("granteeUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessGrant" ADD CONSTRAINT "AccessGrant_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManagementRelationship" ADD CONSTRAINT "ManagementRelationship_managerUserId_fkey" FOREIGN KEY ("managerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManagementRelationship" ADD CONSTRAINT "ManagementRelationship_subjectUserId_fkey" FOREIGN KEY ("subjectUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManagementRelationship" ADD CONSTRAINT "ManagementRelationship_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManagementModuleGrant" ADD CONSTRAINT "ManagementModuleGrant_relationshipId_fkey" FOREIGN KEY ("relationshipId") REFERENCES "ManagementRelationship"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordPrivacyController" ADD CONSTRAINT "RecordPrivacyController_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordPrivacyController" ADD CONSTRAINT "RecordPrivacyController_privacyControllerUserId_fkey" FOREIGN KEY ("privacyControllerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordPrivacySelectedUser" ADD CONSTRAINT "RecordPrivacySelectedUser_privacyId_fkey" FOREIGN KEY ("privacyId") REFERENCES "RecordPrivacyController"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubjectRestriction" ADD CONSTRAINT "SubjectRestriction_subjectUserId_fkey" FOREIGN KEY ("subjectUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuardianshipArrangement" ADD CONSTRAINT "GuardianshipArrangement_guardianUserId_fkey" FOREIGN KEY ("guardianUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuardianshipArrangement" ADD CONSTRAINT "GuardianshipArrangement_subjectUserId_fkey" FOREIGN KEY ("subjectUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AccessGrant"
  ADD CONSTRAINT "AccessGrant_personal_owner_check"
  CHECK (
    ("ownershipScope" = 'PERSONAL' AND "ownerUserId" IS NOT NULL)
    OR ("ownershipScope" = 'HOUSEHOLD')
  );

ALTER TABLE "ManagementRelationship"
  ADD CONSTRAINT "ManagementRelationship_not_self_check"
  CHECK ("managerUserId" <> "subjectUserId");
