-- Fresh baseline for a new Vita database.
-- Generated from the schema produced by the previous migration history,
-- then extended with Core reference-data tables. Pre-release installs
-- start from this file. It does not copy user data or third-party datasets.

-- Search indexes need pg_trgm before GIN gin_trgm_ops indexes are created.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'MEMBER');

-- CreateEnum
CREATE TYPE "UserAccountState" AS ENUM ('IDENTITY_ONLY', 'LOGIN_ENABLED', 'LOGIN_SUSPENDED', 'DEACTIVATED', 'PENDING_DELETION');

-- CreateEnum
CREATE TYPE "AuthCredentialType" AS ENUM ('PASSWORD');

-- CreateEnum
CREATE TYPE "UnitSystem" AS ENUM ('IMPERIAL', 'METRIC');

-- CreateEnum
CREATE TYPE "HouseholdRole" AS ENUM ('ADMIN', 'MEMBER');

-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('QUEUED', 'DELIVERED', 'DROPPED');

-- CreateEnum
CREATE TYPE "NotificationDeliveryKind" AS ENUM ('FULL', 'DISCREET');

-- CreateEnum
CREATE TYPE "FileAssetStatus" AS ENUM ('PENDING', 'READY');

-- CreateEnum
CREATE TYPE "FoodSource" AS ENUM ('USDA_FDC', 'VITA', 'USER', 'CNF', 'OPEN_FOOD_FACTS');

-- CreateEnum
CREATE TYPE "NutritionImportSource" AS ENUM ('USDA_FDC', 'CNF', 'OPEN_FOOD_FACTS');

-- CreateEnum
CREATE TYPE "NutritionImportStatus" AS ENUM ('LOADING', 'LOADED', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "AuditActorKind" AS ENUM ('USER', 'SYSTEM');

-- CreateEnum
CREATE TYPE "AuditContext" AS ENUM ('DIRECT', 'AUTOMATED', 'INTEGRATION', 'ADMIN');

-- CreateEnum
CREATE TYPE "AuditOutcome" AS ENUM ('SUCCESS', 'DENIED');

-- CreateEnum
CREATE TYPE "AuditSensitivity" AS ENUM ('STANDARD', 'SENSITIVE');

-- CreateEnum
CREATE TYPE "RecordSensitivity" AS ENUM ('STANDARD', 'SENSITIVE');

-- CreateEnum
CREATE TYPE "OwnershipScope" AS ENUM ('PERSONAL', 'HOUSEHOLD');

-- CreateEnum
CREATE TYPE "AccessGrantEffect" AS ENUM ('ALLOW', 'DENY');

-- CreateEnum
CREATE TYPE "ManagementRelationshipStatus" AS ENUM ('ACTIVE', 'PENDING_REVIEW', 'REVOKED');

-- CreateEnum
CREATE TYPE "HouseholdRecordVisibility" AS ENUM ('HOUSEHOLD', 'PRIVATE', 'SELECTED_USERS');

-- CreateEnum
CREATE TYPE "FoodLogExistingAccessPolicy" AS ENUM ('PERSONAL', 'HOUSEHOLD');

-- CreateEnum
CREATE TYPE "NutrientDisplayTier" AS ENUM ('core', 'vitamin_mineral', 'detailed');

-- CreateEnum
CREATE TYPE "RecipeQuantityFormat" AS ENUM ('FRACTION', 'DECIMAL');

-- CreateEnum
CREATE TYPE "RedistributionPolicy" AS ENUM ('public_domain', 'attribution_required', 'share_alike', 'no_redistribution', 'unknown');

-- CreateEnum
CREATE TYPE "ReferenceImportStatus" AS ENUM ('LOADING', 'LOADED', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "ShoppingItemSource" AS ENUM ('MANUAL', 'MEAL_PLAN');

-- CreateEnum
CREATE TYPE "ShoppingVisibility" AS ENUM ('HOUSEHOLD', 'PRIVATE', 'SELECTED_USERS');

-- CreateEnum
CREATE TYPE "ShoppingStorePreferenceKind" AS ENUM ('FOOD', 'NAME', 'CATEGORY');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" TEXT,
    "username" TEXT,
    "displayName" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "accountState" "UserAccountState" NOT NULL DEFAULT 'LOGIN_ENABLED',
    "passwordHash" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuthCredential" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "userId" UUID NOT NULL,
    "type" "AuthCredentialType" NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "AuthCredential_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Household" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Household_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HouseholdMember" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "userId" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "role" "HouseholdRole" NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "HouseholdMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "householdId" UUID,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "revokedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InstanceSetting" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "InstanceSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserDataRecord" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),
    "createdById" UUID,
    "updatedById" UUID,
    "metadata" JSONB,
    "label" TEXT NOT NULL,

    CONSTRAINT "UserDataRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InstanceModule" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "moduleId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "unitSystem" "UnitSystem",
    "volumeUnitSystem" "UnitSystem",
    "weightUnitSystem" "UnitSystem",
    "lengthUnitSystem" "UnitSystem",
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "InstanceModule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HouseholdSetting" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "HouseholdSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModuleSetting" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "moduleId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ModuleSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserSetting" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "userId" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UserSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserModulePrivacy" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "userId" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "moduleId" TEXT NOT NULL,
    "locked" BOOLEAN NOT NULL DEFAULT false,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UserModulePrivacy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "recipientUserId" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "moduleId" TEXT NOT NULL,
    "permission" TEXT NOT NULL,
    "eventName" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "resourceType" TEXT,
    "resourceId" TEXT,
    "status" "NotificationStatus" NOT NULL DEFAULT 'QUEUED',
    "deliveryKind" "NotificationDeliveryKind",
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),
    "deliveredAt" TIMESTAMPTZ(6),

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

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
    "sensitivity" "RecordSensitivity" NOT NULL DEFAULT 'STANDARD',
    "ownerModuleId" TEXT,
    "ownerResourceType" TEXT,
    "ownerResourceId" UUID,
    "createdById" UUID,
    "updatedById" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "FileAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Food" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "source" "FoodSource" NOT NULL,
    "sourceId" TEXT NOT NULL,
    "category" TEXT,
    "brand" TEXT,
    "sourceDataset" TEXT,
    "searchVector" tsvector,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),
    "createdById" UUID,
    "updatedById" UUID,

    CONSTRAINT "Food_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FoodNutrient" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "foodId" UUID NOT NULL,
    "nutrientId" UUID NOT NULL,
    "amountPer100g" DECIMAL(16,6) NOT NULL,

    CONSTRAINT "FoodNutrient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FoodPortion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "foodId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "gramWeight" DECIMAL(16,6) NOT NULL,
    "volumeAmount" DECIMAL(16,6),
    "volumeUnit" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "FoodPortion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NutritionImport" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "source" "NutritionImportSource" NOT NULL,
    "datasetVersion" TEXT NOT NULL,
    "loadedAt" TIMESTAMPTZ(6) NOT NULL,
    "translationStatus" "NutritionImportStatus" NOT NULL,
    "translatedAt" TIMESTAMPTZ(6),
    "errorMessage" TEXT,
    "errorDetails" TEXT,
    "stagingPurgedAt" TIMESTAMPTZ(6),
    "foodCount" INTEGER,
    "nutrientCount" INTEGER,
    "portionCount" INTEGER,
    "stagingRowCount" INTEGER,
    "keepStaging" BOOLEAN NOT NULL DEFAULT false,
    "report" JSONB,
    "checkpointPhase" TEXT,
    "checkpointFile" TEXT,
    "checkpointOrdinal" INTEGER,
    "checkpointCounts" JSONB,
    "checkpointOptions" JSONB,
    "checkpointFiles" JSONB,
    "checkpointUpdatedAt" TIMESTAMPTZ(6),
    "resumeExpiresAt" TIMESTAMPTZ(6),
    "resumeSupersededAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "NutritionImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "occurredAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorUserId" UUID,
    "actorKind" "AuditActorKind" NOT NULL,
    "actorProcess" TEXT,
    "action" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT,
    "moduleId" TEXT NOT NULL,
    "householdId" UUID,
    "ownerUserId" UUID,
    "sensitivity" "AuditSensitivity" NOT NULL,
    "outcome" "AuditOutcome" NOT NULL,
    "context" "AuditContext" NOT NULL,
    "metadata" JSONB,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsdaFood" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "fdcId" TEXT NOT NULL,
    "dataType" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "foodCategoryId" TEXT,
    "publicationDate" TEXT,
    "marketCountry" TEXT,
    "tradeChannel" TEXT,
    "microbeData" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UsdaFood_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsdaNutrient" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "usdaId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unitName" TEXT NOT NULL,
    "nutrientNbr" TEXT,
    "rank" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UsdaNutrient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsdaFoodNutrient" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "usdaId" TEXT NOT NULL,
    "fdcId" TEXT NOT NULL,
    "nutrientId" TEXT NOT NULL,
    "amount" TEXT,
    "dataPoints" TEXT,
    "derivationId" TEXT,
    "min" TEXT,
    "max" TEXT,
    "median" TEXT,
    "footnote" TEXT,
    "minYearAcquired" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UsdaFoodNutrient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsdaFoodPortion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "usdaId" TEXT NOT NULL,
    "fdcId" TEXT NOT NULL,
    "seqNum" TEXT,
    "amount" TEXT,
    "measureUnitId" TEXT,
    "portionDescription" TEXT,
    "modifier" TEXT,
    "gramWeight" TEXT,
    "dataPoints" TEXT,
    "footnote" TEXT,
    "minYearAcquired" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UsdaFoodPortion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsdaMeasureUnit" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "usdaId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UsdaMeasureUnit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsdaFoodCategory" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "usdaId" TEXT NOT NULL,
    "code" TEXT,
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UsdaFoodCategory_pkey" PRIMARY KEY ("id")
);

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
CREATE TABLE "FoodLogAccessMigration" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "policy" "FoodLogExistingAccessPolicy" NOT NULL,
    "cutoffAt" TIMESTAMPTZ(6) NOT NULL,
    "appliedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT NOT NULL,

    CONSTRAINT "FoodLogAccessMigration_pkey" PRIMARY KEY ("id")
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

-- CreateTable
CREATE TABLE "UsdaBrandedFood" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "fdcId" TEXT NOT NULL,
    "brandOwner" TEXT,
    "brandName" TEXT,
    "subbrandName" TEXT,
    "gtinUpc" TEXT,
    "ingredients" TEXT,
    "notASignificantSourceOf" TEXT,
    "servingSize" TEXT,
    "servingSizeUnit" TEXT,
    "householdServingFulltext" TEXT,
    "brandedFoodCategory" TEXT,
    "dataSource" TEXT,
    "packageWeight" TEXT,
    "modifiedDate" TEXT,
    "availableDate" TEXT,
    "marketCountry" TEXT,
    "discontinuedDate" TEXT,
    "preparationStateCode" TEXT,
    "tradeChannel" TEXT,
    "shortDescription" TEXT,
    "materialCode" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UsdaBrandedFood_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsdaSkippedFood" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "fdcId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UsdaSkippedFood_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CnfFood" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "foodCode" TEXT NOT NULL,
    "foodDescriptionEn" TEXT NOT NULL,
    "foodDescriptionFr" TEXT,
    "alternateDescriptionEn" TEXT,
    "alternateDescriptionFr" TEXT,
    "foodSourceCode" TEXT,
    "usdaNdbCode" TEXT,
    "cnfFoodGroupCode" TEXT,
    "commentEn" TEXT,
    "commentFr" TEXT,
    "scientificName" TEXT,
    "foodLastUpdatedDate" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CnfFood_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CnfFoodGroup" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "foodGroupCode" TEXT NOT NULL,
    "descriptionEn" TEXT NOT NULL,
    "descriptionFr" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CnfFoodGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CnfNutrient" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "nutrientCode" TEXT NOT NULL,
    "nutrientSymbol" TEXT,
    "nutrientUnit" TEXT NOT NULL,
    "nutrientNameEn" TEXT NOT NULL,
    "nutrientNameFr" TEXT,
    "tagname" TEXT,
    "nutrientDecimals" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CnfNutrient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CnfNutrientAmount" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "foodCode" TEXT NOT NULL,
    "nutrientCode" TEXT NOT NULL,
    "nutrientAmount" TEXT,
    "stdError" TEXT,
    "observations" TEXT,
    "nutrientSourceCode" TEXT,
    "nutrientLastUpdatedDate" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CnfNutrientAmount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CnfMeasureWeightConversion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "foodCode" TEXT NOT NULL,
    "measureTypeCode" TEXT NOT NULL,
    "measureCode" TEXT NOT NULL,
    "measureWeightConversion" TEXT,
    "measureWeightConversionLastUpdatedDate" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CnfMeasureWeightConversion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CnfMeasureType" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "measureTypeCode" TEXT NOT NULL,
    "descriptionEn" TEXT NOT NULL,
    "descriptionFr" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CnfMeasureType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CnfMeasureName" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importId" UUID NOT NULL,
    "measureCode" TEXT NOT NULL,
    "descriptionEn" TEXT NOT NULL,
    "descriptionFr" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CnfMeasureName_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LinkedFood" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "LinkedFood_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LinkedFoodMember" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "linkedFoodId" UUID NOT NULL,
    "foodId" UUID NOT NULL,
    "source" "FoodSource" NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "LinkedFoodMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LinkedFoodNutrient" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "linkedFoodId" UUID NOT NULL,
    "nutrientId" UUID NOT NULL,
    "amountPer100g" DECIMAL(16,6) NOT NULL,
    "suppliedSource" "FoodSource" NOT NULL,
    "suppliedFoodId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "LinkedFoodNutrient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LinkedFoodPortion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "linkedFoodId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "gramWeight" DECIMAL(16,6) NOT NULL,
    "volumeAmount" DECIMAL(16,6),
    "volumeUnit" TEXT,
    "suppliedSource" "FoodSource" NOT NULL,
    "suppliedFoodId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "LinkedFoodPortion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FoodLogEntry" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "ownershipScope" "OwnershipScope" NOT NULL DEFAULT 'PERSONAL',
    "sensitivity" "RecordSensitivity" NOT NULL DEFAULT 'STANDARD',
    "eatenAt" TIMESTAMPTZ(6) NOT NULL,
    "recipeId" UUID,
    "foodId" UUID,
    "title" TEXT,
    "servings" DECIMAL(16,6),
    "quantity" DECIMAL(16,6),
    "unit" TEXT,
    "photoAssetId" UUID,
    "note" TEXT,
    "nutritionSnapshot" JSONB NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "FoodLogEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MealSlot" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "ownershipScope" "OwnershipScope" NOT NULL DEFAULT 'HOUSEHOLD',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "MealSlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MealPlanEntry" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "slotId" UUID NOT NULL,
    "recipeId" UUID,
    "title" TEXT,
    "servings" DECIMAL(16,6) NOT NULL,
    "note" TEXT,
    "createdById" UUID,
    "updatedById" UUID,
    "ownershipScope" "OwnershipScope" NOT NULL DEFAULT 'HOUSEHOLD',
    "visibility" "HouseholdRecordVisibility" NOT NULL DEFAULT 'HOUSEHOLD',
    "privacyControllerUserId" UUID,
    "sensitivity" "RecordSensitivity" NOT NULL DEFAULT 'STANDARD',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "MealPlanEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FoodProfile" (
    "entityId" UUID NOT NULL,
    "brand" TEXT,
    "isPackaged" BOOLEAN NOT NULL DEFAULT false,
    "foodCategory" TEXT,
    "defaultServingDescription" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "FoodProfile_pkey" PRIMARY KEY ("entityId")
);

-- CreateTable
CREATE TABLE "Nutrient" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "displayTier" "NutrientDisplayTier" NOT NULL DEFAULT 'detailed',
    "parentCode" TEXT,
    "displayOrder" INTEGER NOT NULL DEFAULT 100000,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Nutrient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PantryLocation" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "parentId" UUID,
    "createdById" UUID,
    "updatedById" UUID,
    "ownershipScope" "OwnershipScope" NOT NULL DEFAULT 'HOUSEHOLD',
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
    "categories" TEXT[] DEFAULT ARRAY['food']::TEXT[],
    "createdById" UUID,
    "updatedById" UUID,
    "ownershipScope" "OwnershipScope" NOT NULL DEFAULT 'HOUSEHOLD',
    "visibility" "HouseholdRecordVisibility" NOT NULL DEFAULT 'HOUSEHOLD',
    "privacyControllerUserId" UUID,
    "sensitivity" "RecordSensitivity" NOT NULL DEFAULT 'STANDARD',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "PantryItem_pkey" PRIMARY KEY ("id")
);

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

-- CreateTable
CREATE TABLE "Recipe" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID NOT NULL,
    "moduleId" TEXT NOT NULL DEFAULT 'recipes',
    "title" TEXT NOT NULL,
    "description" TEXT,
    "prepMinutes" INTEGER,
    "cookMinutes" INTEGER,
    "servings" DECIMAL(16,6) NOT NULL,
    "sourceUrl" TEXT,
    "unitSystem" "UnitSystem",
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "photoFileAssetId" UUID,
    "createdById" UUID,
    "updatedById" UUID,
    "ownershipScope" "OwnershipScope" NOT NULL DEFAULT 'HOUSEHOLD',
    "visibility" "HouseholdRecordVisibility" NOT NULL DEFAULT 'HOUSEHOLD',
    "privacyControllerUserId" UUID,
    "sensitivity" "RecordSensitivity" NOT NULL DEFAULT 'STANDARD',
    "lastCookedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "Recipe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecipeIngredient" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "recipeId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "quantity" DECIMAL(16,6) NOT NULL,
    "quantityDisplay" TEXT NOT NULL DEFAULT '',
    "quantityFormat" "RecipeQuantityFormat" NOT NULL DEFAULT 'DECIMAL',
    "quantityNumerator" BIGINT NOT NULL DEFAULT 0,
    "quantityDenominator" BIGINT NOT NULL DEFAULT 1,
    "unit" TEXT NOT NULL,
    "foodId" UUID,
    "subRecipeId" UUID,
    "name" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "RecipeIngredient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecipeStep" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "recipeId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "RecipeStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecipeIngredientHeading" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "recipeId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "beforeIndex" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "RecipeIngredientHeading_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecipeExtraTime" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "recipeId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "minutes" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "RecipeExtraTime_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecipeStepHeading" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "recipeId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "beforeIndex" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "RecipeStepHeading_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DataSource" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "datasetUrl" TEXT,
    "licenseName" TEXT,
    "licenseUrl" TEXT,
    "extraLicenseName" TEXT,
    "extraLicenseUrl" TEXT,
    "attributionText" TEXT NOT NULL,
    "redistributionPolicy" "RedistributionPolicy" NOT NULL,
    "notes" TEXT,
    "defaultPriority" INTEGER NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "DataSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReferenceImport" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "sourceCode" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "datasetVersion" TEXT NOT NULL,
    "loadedAt" TIMESTAMPTZ(6) NOT NULL,
    "translationStatus" "ReferenceImportStatus" NOT NULL,
    "translatedAt" TIMESTAMPTZ(6),
    "errorMessage" TEXT,
    "errorDetails" TEXT,
    "stagingPurgedAt" TIMESTAMPTZ(6),
    "entityCounts" JSONB,
    "totalImportedCount" INTEGER,
    "stagingRowCount" INTEGER,
    "keepStaging" BOOLEAN NOT NULL DEFAULT false,
    "report" JSONB,
    "checkpointPhase" TEXT,
    "checkpointFile" TEXT,
    "checkpointOrdinal" INTEGER,
    "checkpointCounts" JSONB,
    "checkpointOptions" JSONB,
    "checkpointFiles" JSONB,
    "checkpointUpdatedAt" TIMESTAMPTZ(6),
    "resumeExpiresAt" TIMESTAMPTZ(6),
    "resumeSupersededAt" TIMESTAMPTZ(6),
    "transformationVersion" TEXT NOT NULL,
    "licenseSnapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ReferenceImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReferenceEntity" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "entityKind" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "householdId" UUID,
    "canonicalName" TEXT NOT NULL,
    "scientificName" TEXT,
    "description" TEXT,
    "searchVector" tsvector,
    "metadata" JSONB,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),
    "createdById" UUID,
    "updatedById" UUID,

    CONSTRAINT "ReferenceEntity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SourceRecord" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "sourceCode" TEXT NOT NULL,
    "sourceRecordId" TEXT NOT NULL,
    "sourceDataset" TEXT,
    "entityKind" TEXT NOT NULL,
    "canonicalEntityId" UUID,
    "importId" UUID,
    "datasetVersion" TEXT NOT NULL,
    "rawName" TEXT NOT NULL,
    "rawPayloadHash" TEXT,
    "transformationVersion" TEXT NOT NULL,
    "transformations" JSONB NOT NULL,
    "importedAt" TIMESTAMPTZ(6) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "SourceRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntityIdentifier" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "entityId" UUID NOT NULL,
    "scheme" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "sourceRecordId" UUID,
    "sourceLocalKey" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "EntityIdentifier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntityAlias" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "entityId" UUID NOT NULL,
    "alias" TEXT NOT NULL,
    "aliasType" TEXT NOT NULL,
    "locale" TEXT,
    "sourceRecordId" UUID,
    "sourceLocalKey" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "EntityAlias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassificationScheme" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isHierarchical" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ClassificationScheme_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassificationTerm" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "schemeId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "parentTermId" UUID,
    "description" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ClassificationTerm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntityClassification" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "entityId" UUID NOT NULL,
    "termId" UUID NOT NULL,
    "sourceRecordId" UUID,
    "sourceLocalKey" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "EntityClassification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntityRelationship" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "fromEntityId" UUID NOT NULL,
    "toEntityId" UUID NOT NULL,
    "relationshipType" TEXT NOT NULL,
    "qualifier" TEXT,
    "amountMin" DECIMAL(16,6),
    "amountMax" DECIMAL(16,6),
    "amountUnit" TEXT,
    "notes" TEXT,
    "sourceRecordId" UUID,
    "importId" UUID,
    "sourceLocalKey" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "EntityRelationship_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntityClaim" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "entityId" UUID NOT NULL,
    "claimType" TEXT NOT NULL,
    "subjectEntityId" UUID,
    "severity" TEXT,
    "population" TEXT,
    "summary" TEXT NOT NULL,
    "detail" TEXT,
    "evidenceLevel" TEXT,
    "citationText" TEXT,
    "sourceRecordId" UUID,
    "importId" UUID,
    "sourceLocalKey" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "EntityClaim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntityMatch" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "entityId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "EntityMatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntityMatchMember" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "matchId" UUID NOT NULL,
    "sourceRecordId" UUID NOT NULL,
    "sourceCode" TEXT NOT NULL,
    "sourceDataset" TEXT,
    "matchStatus" TEXT NOT NULL,
    "matchMethod" TEXT NOT NULL,
    "reviewedById" UUID,
    "reviewedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "EntityMatchMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SampleNote" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "fileAssetId" UUID,
    "createdById" UUID,
    "updatedById" UUID,
    "ownershipScope" "OwnershipScope" NOT NULL DEFAULT 'HOUSEHOLD',
    "visibility" "HouseholdRecordVisibility" NOT NULL DEFAULT 'HOUSEHOLD',
    "privacyControllerUserId" UUID,
    "sensitivity" "RecordSensitivity" NOT NULL DEFAULT 'STANDARD',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "SampleNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShoppingList" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "createdById" UUID,
    "updatedById" UUID,
    "ownershipScope" "OwnershipScope" NOT NULL DEFAULT 'HOUSEHOLD',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "ShoppingList_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShoppingItem" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID NOT NULL,
    "listId" UUID NOT NULL,
    "foodId" UUID,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "quantity" DECIMAL(16,6),
    "unit" TEXT,
    "checked" BOOLEAN NOT NULL DEFAULT false,
    "checkedBy" UUID,
    "checkedAt" TIMESTAMPTZ(6),
    "source" "ShoppingItemSource" NOT NULL DEFAULT 'MANUAL',
    "sourceModule" TEXT NOT NULL DEFAULT 'shopping',
    "store" TEXT,
    "category" TEXT,
    "visibility" "ShoppingVisibility" NOT NULL DEFAULT 'HOUSEHOLD',
    "ownershipScope" "OwnershipScope" NOT NULL DEFAULT 'HOUSEHOLD',
    "privacyControllerUserId" UUID,
    "sensitivity" "RecordSensitivity" NOT NULL DEFAULT 'STANDARD',
    "createdBy" UUID NOT NULL,
    "updatedById" UUID,
    "generationStart" DATE,
    "generationEnd" DATE,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "ShoppingItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShoppingItemVisibleUser" (
    "itemId" UUID NOT NULL,
    "userId" UUID NOT NULL,

    CONSTRAINT "ShoppingItemVisibleUser_pkey" PRIMARY KEY ("itemId","userId")
);

-- CreateTable
CREATE TABLE "ShoppingStorePreference" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "householdId" UUID NOT NULL,
    "kind" "ShoppingStorePreferenceKind" NOT NULL,
    "matchKey" TEXT NOT NULL,
    "store" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ShoppingStorePreference_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE INDEX "AuthCredential_userId_idx" ON "AuthCredential"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "AuthCredential_userId_type_key" ON "AuthCredential"("userId", "type");

-- CreateIndex
CREATE INDEX "HouseholdMember_householdId_idx" ON "HouseholdMember"("householdId");

-- CreateIndex
CREATE UNIQUE INDEX "HouseholdMember_userId_householdId_key" ON "HouseholdMember"("userId", "householdId");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Session_householdId_idx" ON "Session"("householdId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "InstanceSetting_key_key" ON "InstanceSetting"("key");

-- CreateIndex
CREATE INDEX "UserDataRecord_deletedAt_idx" ON "UserDataRecord"("deletedAt");

-- CreateIndex
CREATE INDEX "UserDataRecord_createdById_idx" ON "UserDataRecord"("createdById");

-- CreateIndex
CREATE INDEX "UserDataRecord_updatedById_idx" ON "UserDataRecord"("updatedById");

-- CreateIndex
CREATE UNIQUE INDEX "InstanceModule_moduleId_key" ON "InstanceModule"("moduleId");

-- CreateIndex
CREATE UNIQUE INDEX "HouseholdSetting_householdId_key_key" ON "HouseholdSetting"("householdId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "ModuleSetting_moduleId_key_key" ON "ModuleSetting"("moduleId", "key");

-- CreateIndex
CREATE INDEX "UserSetting_householdId_idx" ON "UserSetting"("householdId");

-- CreateIndex
CREATE UNIQUE INDEX "UserSetting_userId_householdId_key_key" ON "UserSetting"("userId", "householdId", "key");

-- CreateIndex
CREATE INDEX "UserModulePrivacy_householdId_idx" ON "UserModulePrivacy"("householdId");

-- CreateIndex
CREATE INDEX "UserModulePrivacy_userId_idx" ON "UserModulePrivacy"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "UserModulePrivacy_userId_householdId_moduleId_key" ON "UserModulePrivacy"("userId", "householdId", "moduleId");

-- CreateIndex
CREATE INDEX "Notification_recipientUserId_createdAt_idx" ON "Notification"("recipientUserId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_householdId_idx" ON "Notification"("householdId");

-- CreateIndex
CREATE INDEX "Notification_deletedAt_idx" ON "Notification"("deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_recipientUserId_eventId_key" ON "Notification"("recipientUserId", "eventId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceState_userId_moduleId_workspaceKey_key" ON "WorkspaceState"("userId", "moduleId", "workspaceKey");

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

-- CreateIndex
CREATE INDEX "FileAsset_updatedById_idx" ON "FileAsset"("updatedById");

-- CreateIndex
CREATE INDEX "FileAsset_ownerResourceType_ownerResourceId_idx" ON "FileAsset"("ownerResourceType", "ownerResourceId");

-- CreateIndex
CREATE INDEX "Food_householdId_idx" ON "Food"("householdId");

-- CreateIndex
CREATE INDEX "Food_deletedAt_idx" ON "Food"("deletedAt");

-- CreateIndex
CREATE INDEX "Food_createdById_idx" ON "Food"("createdById");

-- CreateIndex
CREATE INDEX "Food_updatedById_idx" ON "Food"("updatedById");

-- CreateIndex
CREATE INDEX "Food_source_idx" ON "Food"("source");

-- CreateIndex
CREATE INDEX "Food_name_trgm_idx" ON "Food" USING GIN ("name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Food_searchVector_idx" ON "Food" USING GIN ("searchVector");

-- CreateIndex
CREATE UNIQUE INDEX "Food_source_sourceId_key" ON "Food"("source", "sourceId");

-- CreateIndex
CREATE INDEX "FoodNutrient_nutrientId_idx" ON "FoodNutrient"("nutrientId");

-- CreateIndex
CREATE UNIQUE INDEX "FoodNutrient_foodId_nutrientId_key" ON "FoodNutrient"("foodId", "nutrientId");

-- CreateIndex
CREATE INDEX "FoodPortion_foodId_idx" ON "FoodPortion"("foodId");

-- CreateIndex
CREATE UNIQUE INDEX "FoodPortion_foodId_position_key" ON "FoodPortion"("foodId", "position");

-- CreateIndex
CREATE INDEX "AuditEvent_actorUserId_occurredAt_idx" ON "AuditEvent"("actorUserId", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditEvent_ownerUserId_occurredAt_idx" ON "AuditEvent"("ownerUserId", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditEvent_householdId_occurredAt_idx" ON "AuditEvent"("householdId", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditEvent_resourceType_resourceId_idx" ON "AuditEvent"("resourceType", "resourceId");

-- CreateIndex
CREATE INDEX "AuditEvent_moduleId_occurredAt_idx" ON "AuditEvent"("moduleId", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "UsdaFood_importId_fdcId_key" ON "UsdaFood"("importId", "fdcId");

-- CreateIndex
CREATE UNIQUE INDEX "UsdaNutrient_importId_usdaId_key" ON "UsdaNutrient"("importId", "usdaId");

-- CreateIndex
CREATE INDEX "UsdaFoodNutrient_importId_fdcId_idx" ON "UsdaFoodNutrient"("importId", "fdcId");

-- CreateIndex
CREATE UNIQUE INDEX "UsdaFoodNutrient_importId_usdaId_key" ON "UsdaFoodNutrient"("importId", "usdaId");

-- CreateIndex
CREATE INDEX "UsdaFoodPortion_importId_fdcId_idx" ON "UsdaFoodPortion"("importId", "fdcId");

-- CreateIndex
CREATE UNIQUE INDEX "UsdaFoodPortion_importId_usdaId_key" ON "UsdaFoodPortion"("importId", "usdaId");

-- CreateIndex
CREATE UNIQUE INDEX "UsdaMeasureUnit_importId_usdaId_key" ON "UsdaMeasureUnit"("importId", "usdaId");

-- CreateIndex
CREATE UNIQUE INDEX "UsdaFoodCategory_importId_usdaId_key" ON "UsdaFoodCategory"("importId", "usdaId");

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
CREATE INDEX "ManagementModuleGrant_moduleId_idx" ON "ManagementModuleGrant"("moduleId");

-- CreateIndex
CREATE UNIQUE INDEX "ManagementModuleGrant_relationshipId_moduleId_key" ON "ManagementModuleGrant"("relationshipId", "moduleId");

-- CreateIndex
CREATE INDEX "RecordPrivacyController_householdId_idx" ON "RecordPrivacyController"("householdId");

-- CreateIndex
CREATE INDEX "RecordPrivacyController_privacyControllerUserId_idx" ON "RecordPrivacyController"("privacyControllerUserId");

-- CreateIndex
CREATE INDEX "RecordPrivacyController_deletedAt_idx" ON "RecordPrivacyController"("deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "RecordPrivacyController_moduleId_resourceType_resourceId_key" ON "RecordPrivacyController"("moduleId", "resourceType", "resourceId");

-- CreateIndex
CREATE INDEX "RecordPrivacySelectedUser_userId_idx" ON "RecordPrivacySelectedUser"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "RecordPrivacySelectedUser_privacyId_userId_key" ON "RecordPrivacySelectedUser"("privacyId", "userId");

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

-- CreateIndex
CREATE UNIQUE INDEX "UsdaBrandedFood_importId_fdcId_key" ON "UsdaBrandedFood"("importId", "fdcId");

-- CreateIndex
CREATE UNIQUE INDEX "UsdaSkippedFood_importId_fdcId_key" ON "UsdaSkippedFood"("importId", "fdcId");

-- CreateIndex
CREATE UNIQUE INDEX "CnfFood_importId_foodCode_key" ON "CnfFood"("importId", "foodCode");

-- CreateIndex
CREATE UNIQUE INDEX "CnfFoodGroup_importId_foodGroupCode_key" ON "CnfFoodGroup"("importId", "foodGroupCode");

-- CreateIndex
CREATE UNIQUE INDEX "CnfNutrient_importId_nutrientCode_key" ON "CnfNutrient"("importId", "nutrientCode");

-- CreateIndex
CREATE UNIQUE INDEX "CnfNutrientAmount_importId_foodCode_nutrientCode_key" ON "CnfNutrientAmount"("importId", "foodCode", "nutrientCode");

-- CreateIndex
CREATE UNIQUE INDEX "CnfMeasureWeightConversion_importId_foodCode_measureTypeCod_key" ON "CnfMeasureWeightConversion"("importId", "foodCode", "measureTypeCode", "measureCode");

-- CreateIndex
CREATE UNIQUE INDEX "CnfMeasureType_importId_measureTypeCode_key" ON "CnfMeasureType"("importId", "measureTypeCode");

-- CreateIndex
CREATE UNIQUE INDEX "CnfMeasureName_importId_measureCode_key" ON "CnfMeasureName"("importId", "measureCode");

-- CreateIndex
CREATE UNIQUE INDEX "LinkedFoodMember_foodId_key" ON "LinkedFoodMember"("foodId");

-- CreateIndex
CREATE INDEX "LinkedFoodMember_linkedFoodId_idx" ON "LinkedFoodMember"("linkedFoodId");

-- CreateIndex
CREATE INDEX "LinkedFoodMember_linkedFoodId_source_idx" ON "LinkedFoodMember"("linkedFoodId", "source");

-- CreateIndex
CREATE INDEX "LinkedFoodNutrient_nutrientId_idx" ON "LinkedFoodNutrient"("nutrientId");

-- CreateIndex
CREATE INDEX "LinkedFoodNutrient_suppliedFoodId_idx" ON "LinkedFoodNutrient"("suppliedFoodId");

-- CreateIndex
CREATE UNIQUE INDEX "LinkedFoodNutrient_linkedFoodId_nutrientId_key" ON "LinkedFoodNutrient"("linkedFoodId", "nutrientId");

-- CreateIndex
CREATE INDEX "LinkedFoodPortion_linkedFoodId_idx" ON "LinkedFoodPortion"("linkedFoodId");

-- CreateIndex
CREATE INDEX "LinkedFoodPortion_suppliedFoodId_idx" ON "LinkedFoodPortion"("suppliedFoodId");

-- CreateIndex
CREATE UNIQUE INDEX "LinkedFoodPortion_linkedFoodId_position_key" ON "LinkedFoodPortion"("linkedFoodId", "position");

-- CreateIndex
CREATE INDEX "FoodLogEntry_householdId_eatenAt_idx" ON "FoodLogEntry"("householdId", "eatenAt");

-- CreateIndex
CREATE INDEX "FoodLogEntry_householdId_userId_eatenAt_idx" ON "FoodLogEntry"("householdId", "userId", "eatenAt");

-- CreateIndex
CREATE INDEX "FoodLogEntry_ownershipScope_idx" ON "FoodLogEntry"("ownershipScope");

-- CreateIndex
CREATE INDEX "FoodLogEntry_recipeId_idx" ON "FoodLogEntry"("recipeId");

-- CreateIndex
CREATE INDEX "FoodLogEntry_foodId_idx" ON "FoodLogEntry"("foodId");

-- CreateIndex
CREATE INDEX "FoodLogEntry_photoAssetId_idx" ON "FoodLogEntry"("photoAssetId");

-- CreateIndex
CREATE INDEX "FoodLogEntry_createdById_idx" ON "FoodLogEntry"("createdById");

-- CreateIndex
CREATE INDEX "FoodLogEntry_updatedById_idx" ON "FoodLogEntry"("updatedById");

-- CreateIndex
CREATE INDEX "MealSlot_householdId_idx" ON "MealSlot"("householdId");

-- CreateIndex
CREATE INDEX "MealSlot_updatedById_idx" ON "MealSlot"("updatedById");

-- CreateIndex
CREATE INDEX "MealPlanEntry_householdId_date_idx" ON "MealPlanEntry"("householdId", "date");

-- CreateIndex
CREATE INDEX "MealPlanEntry_slotId_idx" ON "MealPlanEntry"("slotId");

-- CreateIndex
CREATE INDEX "MealPlanEntry_recipeId_idx" ON "MealPlanEntry"("recipeId");

-- CreateIndex
CREATE INDEX "MealPlanEntry_updatedById_idx" ON "MealPlanEntry"("updatedById");

-- CreateIndex
CREATE INDEX "MealPlanEntry_privacyControllerUserId_idx" ON "MealPlanEntry"("privacyControllerUserId");

-- CreateIndex
CREATE INDEX "FoodProfile_foodCategory_idx" ON "FoodProfile"("foodCategory");

-- CreateIndex
CREATE INDEX "FoodProfile_isPackaged_idx" ON "FoodProfile"("isPackaged");

-- CreateIndex
CREATE UNIQUE INDEX "Nutrient_code_key" ON "Nutrient"("code");

-- CreateIndex
CREATE INDEX "Nutrient_displayOrder_idx" ON "Nutrient"("displayOrder");

-- CreateIndex
CREATE INDEX "Nutrient_parentCode_idx" ON "Nutrient"("parentCode");

-- CreateIndex
CREATE INDEX "PantryLocation_householdId_idx" ON "PantryLocation"("householdId");

-- CreateIndex
CREATE INDEX "PantryLocation_parentId_idx" ON "PantryLocation"("parentId");

-- CreateIndex
CREATE INDEX "PantryLocation_updatedById_idx" ON "PantryLocation"("updatedById");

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

-- CreateIndex
CREATE INDEX "PantryItem_updatedById_idx" ON "PantryItem"("updatedById");

-- CreateIndex
CREATE INDEX "PantryItem_privacyControllerUserId_idx" ON "PantryItem"("privacyControllerUserId");

-- CreateIndex
CREATE INDEX "PantryRestockEvent_householdId_shoppingItemId_idx" ON "PantryRestockEvent"("householdId", "shoppingItemId");

-- CreateIndex
CREATE UNIQUE INDEX "PantryRestockEvent_eventName_eventId_key" ON "PantryRestockEvent"("eventName", "eventId");

-- CreateIndex
CREATE UNIQUE INDEX "PantryRestockAddition_purchaseEventId_key" ON "PantryRestockAddition"("purchaseEventId");

-- CreateIndex
CREATE INDEX "PantryRestockAddition_householdId_shoppingItemId_idx" ON "PantryRestockAddition"("householdId", "shoppingItemId");

-- CreateIndex
CREATE INDEX "PantryRestockAddition_pantryItemId_idx" ON "PantryRestockAddition"("pantryItemId");

-- CreateIndex
CREATE INDEX "Recipe_householdId_moduleId_idx" ON "Recipe"("householdId", "moduleId");

-- CreateIndex
CREATE INDEX "Recipe_updatedById_idx" ON "Recipe"("updatedById");

-- CreateIndex
CREATE INDEX "Recipe_privacyControllerUserId_idx" ON "Recipe"("privacyControllerUserId");

-- CreateIndex
CREATE INDEX "RecipeIngredient_recipeId_idx" ON "RecipeIngredient"("recipeId");

-- CreateIndex
CREATE INDEX "RecipeIngredient_foodId_idx" ON "RecipeIngredient"("foodId");

-- CreateIndex
CREATE INDEX "RecipeIngredient_subRecipeId_idx" ON "RecipeIngredient"("subRecipeId");

-- CreateIndex
CREATE INDEX "RecipeStep_recipeId_idx" ON "RecipeStep"("recipeId");

-- CreateIndex
CREATE INDEX "RecipeIngredientHeading_recipeId_idx" ON "RecipeIngredientHeading"("recipeId");

-- CreateIndex
CREATE INDEX "RecipeExtraTime_recipeId_idx" ON "RecipeExtraTime"("recipeId");

-- CreateIndex
CREATE INDEX "RecipeStepHeading_recipeId_idx" ON "RecipeStepHeading"("recipeId");

-- CreateIndex
CREATE UNIQUE INDEX "DataSource_code_key" ON "DataSource"("code");

-- CreateIndex
CREATE INDEX "DataSource_domain_idx" ON "DataSource"("domain");

-- CreateIndex
CREATE INDEX "DataSource_defaultPriority_idx" ON "DataSource"("defaultPriority");

-- CreateIndex
CREATE INDEX "ReferenceImport_sourceCode_idx" ON "ReferenceImport"("sourceCode");

-- CreateIndex
CREATE INDEX "ReferenceImport_domain_idx" ON "ReferenceImport"("domain");

-- CreateIndex
CREATE INDEX "ReferenceImport_translationStatus_idx" ON "ReferenceImport"("translationStatus");

-- CreateIndex
CREATE INDEX "ReferenceEntity_householdId_idx" ON "ReferenceEntity"("householdId");

-- CreateIndex
CREATE INDEX "ReferenceEntity_deletedAt_idx" ON "ReferenceEntity"("deletedAt");

-- CreateIndex
CREATE INDEX "ReferenceEntity_createdById_idx" ON "ReferenceEntity"("createdById");

-- CreateIndex
CREATE INDEX "ReferenceEntity_updatedById_idx" ON "ReferenceEntity"("updatedById");

-- CreateIndex
CREATE INDEX "ReferenceEntity_domain_idx" ON "ReferenceEntity"("domain");

-- CreateIndex
CREATE INDEX "ReferenceEntity_entityKind_idx" ON "ReferenceEntity"("entityKind");

-- CreateIndex
CREATE INDEX "ReferenceEntity_canonicalName_trgm_idx" ON "ReferenceEntity" USING GIN ("canonicalName" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "ReferenceEntity_scientificName_trgm_idx" ON "ReferenceEntity" USING GIN ("scientificName" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "ReferenceEntity_searchVector_idx" ON "ReferenceEntity" USING GIN ("searchVector");

-- CreateIndex
CREATE INDEX "SourceRecord_canonicalEntityId_idx" ON "SourceRecord"("canonicalEntityId");

-- CreateIndex
CREATE INDEX "SourceRecord_importId_idx" ON "SourceRecord"("importId");

-- CreateIndex
CREATE INDEX "SourceRecord_entityKind_idx" ON "SourceRecord"("entityKind");

-- CreateIndex
CREATE UNIQUE INDEX "SourceRecord_sourceCode_sourceRecordId_key" ON "SourceRecord"("sourceCode", "sourceRecordId");

-- CreateIndex
CREATE INDEX "EntityIdentifier_scheme_value_idx" ON "EntityIdentifier"("scheme", "value");

-- CreateIndex
CREATE INDEX "EntityIdentifier_entityId_idx" ON "EntityIdentifier"("entityId");

-- CreateIndex
CREATE INDEX "EntityIdentifier_sourceRecordId_idx" ON "EntityIdentifier"("sourceRecordId");

-- CreateIndex
CREATE INDEX "EntityAlias_entityId_idx" ON "EntityAlias"("entityId");

-- CreateIndex
CREATE INDEX "EntityAlias_sourceRecordId_idx" ON "EntityAlias"("sourceRecordId");

-- CreateIndex
CREATE INDEX "EntityAlias_alias_trgm_idx" ON "EntityAlias" USING GIN ("alias" gin_trgm_ops);

-- CreateIndex
CREATE UNIQUE INDEX "ClassificationScheme_code_key" ON "ClassificationScheme"("code");

-- CreateIndex
CREATE INDEX "ClassificationScheme_domain_idx" ON "ClassificationScheme"("domain");

-- CreateIndex
CREATE INDEX "ClassificationTerm_parentTermId_idx" ON "ClassificationTerm"("parentTermId");

-- CreateIndex
CREATE UNIQUE INDEX "ClassificationTerm_schemeId_code_key" ON "ClassificationTerm"("schemeId", "code");

-- CreateIndex
CREATE INDEX "EntityClassification_entityId_idx" ON "EntityClassification"("entityId");

-- CreateIndex
CREATE INDEX "EntityClassification_termId_idx" ON "EntityClassification"("termId");

-- CreateIndex
CREATE INDEX "EntityClassification_sourceRecordId_idx" ON "EntityClassification"("sourceRecordId");

-- CreateIndex
CREATE INDEX "EntityRelationship_fromEntityId_idx" ON "EntityRelationship"("fromEntityId");

-- CreateIndex
CREATE INDEX "EntityRelationship_toEntityId_idx" ON "EntityRelationship"("toEntityId");

-- CreateIndex
CREATE INDEX "EntityRelationship_relationshipType_idx" ON "EntityRelationship"("relationshipType");

-- CreateIndex
CREATE INDEX "EntityRelationship_sourceRecordId_idx" ON "EntityRelationship"("sourceRecordId");

-- CreateIndex
CREATE INDEX "EntityRelationship_importId_idx" ON "EntityRelationship"("importId");

-- CreateIndex
CREATE INDEX "EntityClaim_entityId_idx" ON "EntityClaim"("entityId");

-- CreateIndex
CREATE INDEX "EntityClaim_claimType_idx" ON "EntityClaim"("claimType");

-- CreateIndex
CREATE INDEX "EntityClaim_subjectEntityId_idx" ON "EntityClaim"("subjectEntityId");

-- CreateIndex
CREATE INDEX "EntityClaim_sourceRecordId_idx" ON "EntityClaim"("sourceRecordId");

-- CreateIndex
CREATE INDEX "EntityClaim_importId_idx" ON "EntityClaim"("importId");

-- CreateIndex
CREATE UNIQUE INDEX "EntityMatch_entityId_key" ON "EntityMatch"("entityId");

-- CreateIndex
CREATE INDEX "EntityMatchMember_sourceRecordId_idx" ON "EntityMatchMember"("sourceRecordId");

-- CreateIndex
CREATE INDEX "EntityMatchMember_sourceCode_idx" ON "EntityMatchMember"("sourceCode");

-- CreateIndex
CREATE INDEX "EntityMatchMember_matchStatus_idx" ON "EntityMatchMember"("matchStatus");

-- CreateIndex
CREATE INDEX "EntityMatchMember_reviewedById_idx" ON "EntityMatchMember"("reviewedById");

-- CreateIndex
CREATE UNIQUE INDEX "EntityMatchMember_matchId_sourceRecordId_key" ON "EntityMatchMember"("matchId", "sourceRecordId");

-- CreateIndex
CREATE INDEX "SampleNote_householdId_idx" ON "SampleNote"("householdId");

-- CreateIndex
CREATE INDEX "SampleNote_updatedById_idx" ON "SampleNote"("updatedById");

-- CreateIndex
CREATE INDEX "SampleNote_privacyControllerUserId_idx" ON "SampleNote"("privacyControllerUserId");

-- CreateIndex
CREATE INDEX "ShoppingList_householdId_idx" ON "ShoppingList"("householdId");

-- CreateIndex
CREATE INDEX "ShoppingList_updatedById_idx" ON "ShoppingList"("updatedById");

-- CreateIndex
CREATE INDEX "ShoppingItem_householdId_idx" ON "ShoppingItem"("householdId");

-- CreateIndex
CREATE INDEX "ShoppingItem_listId_idx" ON "ShoppingItem"("listId");

-- CreateIndex
CREATE INDEX "ShoppingItem_householdId_nameKey_idx" ON "ShoppingItem"("householdId", "nameKey");

-- CreateIndex
CREATE INDEX "ShoppingItem_foodId_idx" ON "ShoppingItem"("foodId");

-- CreateIndex
CREATE INDEX "ShoppingItem_householdId_store_idx" ON "ShoppingItem"("householdId", "store");

-- CreateIndex
CREATE INDEX "ShoppingItem_listId_generationStart_generationEnd_idx" ON "ShoppingItem"("listId", "generationStart", "generationEnd");

-- CreateIndex
CREATE INDEX "ShoppingItem_updatedById_idx" ON "ShoppingItem"("updatedById");

-- CreateIndex
CREATE INDEX "ShoppingItem_privacyControllerUserId_idx" ON "ShoppingItem"("privacyControllerUserId");

-- CreateIndex
CREATE INDEX "ShoppingItemVisibleUser_userId_idx" ON "ShoppingItemVisibleUser"("userId");

-- CreateIndex
CREATE INDEX "ShoppingStorePreference_householdId_idx" ON "ShoppingStorePreference"("householdId");

-- CreateIndex
CREATE UNIQUE INDEX "ShoppingStorePreference_householdId_kind_matchKey_key" ON "ShoppingStorePreference"("householdId", "kind", "matchKey");

-- AddForeignKey
ALTER TABLE "AuthCredential" ADD CONSTRAINT "AuthCredential_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HouseholdMember" ADD CONSTRAINT "HouseholdMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HouseholdMember" ADD CONSTRAINT "HouseholdMember_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserDataRecord" ADD CONSTRAINT "UserDataRecord_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserDataRecord" ADD CONSTRAINT "UserDataRecord_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HouseholdSetting" ADD CONSTRAINT "HouseholdSetting_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserSetting" ADD CONSTRAINT "UserSetting_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserSetting" ADD CONSTRAINT "UserSetting_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserModulePrivacy" ADD CONSTRAINT "UserModulePrivacy_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserModulePrivacy" ADD CONSTRAINT "UserModulePrivacy_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_recipientUserId_fkey" FOREIGN KEY ("recipientUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceState" ADD CONSTRAINT "WorkspaceState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FileAsset" ADD CONSTRAINT "FileAsset_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FileAsset" ADD CONSTRAINT "FileAsset_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FileAsset" ADD CONSTRAINT "FileAsset_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FileAsset" ADD CONSTRAINT "FileAsset_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Food" ADD CONSTRAINT "Food_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Food" ADD CONSTRAINT "Food_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Food" ADD CONSTRAINT "Food_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodNutrient" ADD CONSTRAINT "FoodNutrient_foodId_fkey" FOREIGN KEY ("foodId") REFERENCES "Food"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodNutrient" ADD CONSTRAINT "FoodNutrient_nutrientId_fkey" FOREIGN KEY ("nutrientId") REFERENCES "Nutrient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodPortion" ADD CONSTRAINT "FoodPortion_foodId_fkey" FOREIGN KEY ("foodId") REFERENCES "Food"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsdaFood" ADD CONSTRAINT "UsdaFood_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsdaNutrient" ADD CONSTRAINT "UsdaNutrient_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsdaFoodNutrient" ADD CONSTRAINT "UsdaFoodNutrient_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsdaFoodPortion" ADD CONSTRAINT "UsdaFoodPortion_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsdaMeasureUnit" ADD CONSTRAINT "UsdaMeasureUnit_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsdaFoodCategory" ADD CONSTRAINT "UsdaFoodCategory_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessGrant" ADD CONSTRAINT "AccessGrant_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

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
ALTER TABLE "RecordPrivacyController" ADD CONSTRAINT "RecordPrivacyController_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordPrivacyController" ADD CONSTRAINT "RecordPrivacyController_privacyControllerUserId_fkey" FOREIGN KEY ("privacyControllerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordPrivacySelectedUser" ADD CONSTRAINT "RecordPrivacySelectedUser_privacyId_fkey" FOREIGN KEY ("privacyId") REFERENCES "RecordPrivacyController"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubjectRestriction" ADD CONSTRAINT "SubjectRestriction_subjectUserId_fkey" FOREIGN KEY ("subjectUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuardianshipArrangement" ADD CONSTRAINT "GuardianshipArrangement_guardianUserId_fkey" FOREIGN KEY ("guardianUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuardianshipArrangement" ADD CONSTRAINT "GuardianshipArrangement_subjectUserId_fkey" FOREIGN KEY ("subjectUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsdaBrandedFood" ADD CONSTRAINT "UsdaBrandedFood_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsdaSkippedFood" ADD CONSTRAINT "UsdaSkippedFood_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CnfFood" ADD CONSTRAINT "CnfFood_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CnfFoodGroup" ADD CONSTRAINT "CnfFoodGroup_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CnfNutrient" ADD CONSTRAINT "CnfNutrient_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CnfNutrientAmount" ADD CONSTRAINT "CnfNutrientAmount_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CnfMeasureWeightConversion" ADD CONSTRAINT "CnfMeasureWeightConversion_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CnfMeasureType" ADD CONSTRAINT "CnfMeasureType_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CnfMeasureName" ADD CONSTRAINT "CnfMeasureName_importId_fkey" FOREIGN KEY ("importId") REFERENCES "NutritionImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LinkedFoodMember" ADD CONSTRAINT "LinkedFoodMember_linkedFoodId_fkey" FOREIGN KEY ("linkedFoodId") REFERENCES "LinkedFood"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LinkedFoodMember" ADD CONSTRAINT "LinkedFoodMember_foodId_fkey" FOREIGN KEY ("foodId") REFERENCES "Food"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LinkedFoodNutrient" ADD CONSTRAINT "LinkedFoodNutrient_linkedFoodId_fkey" FOREIGN KEY ("linkedFoodId") REFERENCES "LinkedFood"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LinkedFoodNutrient" ADD CONSTRAINT "LinkedFoodNutrient_nutrientId_fkey" FOREIGN KEY ("nutrientId") REFERENCES "Nutrient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LinkedFoodNutrient" ADD CONSTRAINT "LinkedFoodNutrient_suppliedFoodId_fkey" FOREIGN KEY ("suppliedFoodId") REFERENCES "Food"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LinkedFoodPortion" ADD CONSTRAINT "LinkedFoodPortion_linkedFoodId_fkey" FOREIGN KEY ("linkedFoodId") REFERENCES "LinkedFood"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LinkedFoodPortion" ADD CONSTRAINT "LinkedFoodPortion_suppliedFoodId_fkey" FOREIGN KEY ("suppliedFoodId") REFERENCES "Food"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealPlanEntry" ADD CONSTRAINT "MealPlanEntry_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "MealSlot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodProfile" ADD CONSTRAINT "FoodProfile_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "ReferenceEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PantryLocation" ADD CONSTRAINT "PantryLocation_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "PantryLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PantryItem" ADD CONSTRAINT "PantryItem_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "PantryLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeIngredient" ADD CONSTRAINT "RecipeIngredient_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeIngredient" ADD CONSTRAINT "RecipeIngredient_subRecipeId_fkey" FOREIGN KEY ("subRecipeId") REFERENCES "Recipe"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeStep" ADD CONSTRAINT "RecipeStep_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeIngredientHeading" ADD CONSTRAINT "RecipeIngredientHeading_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeExtraTime" ADD CONSTRAINT "RecipeExtraTime_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeStepHeading" ADD CONSTRAINT "RecipeStepHeading_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferenceImport" ADD CONSTRAINT "ReferenceImport_sourceCode_fkey" FOREIGN KEY ("sourceCode") REFERENCES "DataSource"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferenceEntity" ADD CONSTRAINT "ReferenceEntity_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferenceEntity" ADD CONSTRAINT "ReferenceEntity_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferenceEntity" ADD CONSTRAINT "ReferenceEntity_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SourceRecord" ADD CONSTRAINT "SourceRecord_sourceCode_fkey" FOREIGN KEY ("sourceCode") REFERENCES "DataSource"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SourceRecord" ADD CONSTRAINT "SourceRecord_canonicalEntityId_fkey" FOREIGN KEY ("canonicalEntityId") REFERENCES "ReferenceEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SourceRecord" ADD CONSTRAINT "SourceRecord_importId_fkey" FOREIGN KEY ("importId") REFERENCES "ReferenceImport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityIdentifier" ADD CONSTRAINT "EntityIdentifier_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "ReferenceEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityIdentifier" ADD CONSTRAINT "EntityIdentifier_sourceRecordId_fkey" FOREIGN KEY ("sourceRecordId") REFERENCES "SourceRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityAlias" ADD CONSTRAINT "EntityAlias_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "ReferenceEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityAlias" ADD CONSTRAINT "EntityAlias_sourceRecordId_fkey" FOREIGN KEY ("sourceRecordId") REFERENCES "SourceRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassificationTerm" ADD CONSTRAINT "ClassificationTerm_schemeId_fkey" FOREIGN KEY ("schemeId") REFERENCES "ClassificationScheme"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassificationTerm" ADD CONSTRAINT "ClassificationTerm_parentTermId_fkey" FOREIGN KEY ("parentTermId") REFERENCES "ClassificationTerm"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityClassification" ADD CONSTRAINT "EntityClassification_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "ReferenceEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityClassification" ADD CONSTRAINT "EntityClassification_termId_fkey" FOREIGN KEY ("termId") REFERENCES "ClassificationTerm"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityClassification" ADD CONSTRAINT "EntityClassification_sourceRecordId_fkey" FOREIGN KEY ("sourceRecordId") REFERENCES "SourceRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityRelationship" ADD CONSTRAINT "EntityRelationship_fromEntityId_fkey" FOREIGN KEY ("fromEntityId") REFERENCES "ReferenceEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityRelationship" ADD CONSTRAINT "EntityRelationship_toEntityId_fkey" FOREIGN KEY ("toEntityId") REFERENCES "ReferenceEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityRelationship" ADD CONSTRAINT "EntityRelationship_sourceRecordId_fkey" FOREIGN KEY ("sourceRecordId") REFERENCES "SourceRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityRelationship" ADD CONSTRAINT "EntityRelationship_importId_fkey" FOREIGN KEY ("importId") REFERENCES "ReferenceImport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityClaim" ADD CONSTRAINT "EntityClaim_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "ReferenceEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityClaim" ADD CONSTRAINT "EntityClaim_subjectEntityId_fkey" FOREIGN KEY ("subjectEntityId") REFERENCES "ReferenceEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityClaim" ADD CONSTRAINT "EntityClaim_sourceRecordId_fkey" FOREIGN KEY ("sourceRecordId") REFERENCES "SourceRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityClaim" ADD CONSTRAINT "EntityClaim_importId_fkey" FOREIGN KEY ("importId") REFERENCES "ReferenceImport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityMatch" ADD CONSTRAINT "EntityMatch_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "ReferenceEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityMatchMember" ADD CONSTRAINT "EntityMatchMember_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "EntityMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityMatchMember" ADD CONSTRAINT "EntityMatchMember_sourceRecordId_fkey" FOREIGN KEY ("sourceRecordId") REFERENCES "SourceRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityMatchMember" ADD CONSTRAINT "EntityMatchMember_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_listId_fkey" FOREIGN KEY ("listId") REFERENCES "ShoppingList"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingItemVisibleUser" ADD CONSTRAINT "ShoppingItemVisibleUser_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ShoppingItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- Extensions, checks, functions, and triggers that Prisma does not generate.
-- These match the objects produced by the previous migration history.

-- USER foods belong to one household. Imported foods are instance-wide and
-- are not soft-deleted.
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

ALTER TABLE "FoodNutrient" ADD CONSTRAINT "FoodNutrient_amount_non_negative_check" CHECK (
  "amountPer100g" >= 0
);

ALTER TABLE "FoodPortion" ADD CONSTRAINT "FoodPortion_gram_weight_positive_check" CHECK (
  "gramWeight" > 0
);

ALTER TABLE "FoodPortion" ADD CONSTRAINT "FoodPortion_volume_pair_check" CHECK (
  (
    "volumeAmount" IS NULL
    AND "volumeUnit" IS NULL
  )
  OR (
    "volumeAmount" IS NOT NULL
    AND "volumeUnit" IS NOT NULL
    AND "volumeAmount" > 0
  )
);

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

ALTER TABLE "PantryItem" ADD CONSTRAINT "PantryItem_quantity_nonnegative_check" CHECK ("quantity" >= 0);

ALTER TABLE "PantryItem" ADD CONSTRAINT "PantryItem_low_stock_nonnegative_check" CHECK ("lowStockThreshold" IS NULL OR "lowStockThreshold" >= 0);

ALTER TABLE "AccessGrant"
  ADD CONSTRAINT "AccessGrant_personal_owner_check"
  CHECK (
    ("ownershipScope" = 'PERSONAL' AND "ownerUserId" IS NOT NULL)
    OR ("ownershipScope" = 'HOUSEHOLD')
  );

ALTER TABLE "ManagementRelationship"
  ADD CONSTRAINT "ManagementRelationship_not_self_check"
  CHECK ("managerUserId" <> "subjectUserId");

CREATE OR REPLACE FUNCTION food_search_vector()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW."searchVector" := to_tsvector(
    'simple',
    coalesce(NEW."name", '') || ' ' ||
    coalesce(NEW."description", '') || ' ' ||
    coalesce(NEW."brand", '') || ' ' ||
    coalesce(NEW."category", '')
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER food_search_vector
BEFORE INSERT OR UPDATE OF "name", "description", "brand", "category"
ON "Food"
FOR EACH ROW
EXECUTE FUNCTION food_search_vector();

CREATE OR REPLACE FUNCTION audit_event_append_only()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'AuditEvent is append-only'
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$;

CREATE TRIGGER audit_event_no_update
BEFORE UPDATE ON "AuditEvent"
FOR EACH ROW
EXECUTE FUNCTION audit_event_append_only();

CREATE TRIGGER audit_event_no_delete
BEFORE DELETE ON "AuditEvent"
FOR EACH ROW
EXECUTE FUNCTION audit_event_append_only();

CREATE TRIGGER audit_event_no_truncate
BEFORE TRUNCATE ON "AuditEvent"
FOR EACH STATEMENT
EXECUTE FUNCTION audit_event_append_only();

-- Reference-data checks, search, and source-local uniqueness.

ALTER TABLE "DataSource" ADD CONSTRAINT "DataSource_code_nonempty_check" CHECK (
  length(btrim("code")) > 0
);
ALTER TABLE "DataSource" ADD CONSTRAINT "DataSource_domain_nonempty_check" CHECK (
  length(btrim("domain")) > 0
);

ALTER TABLE "ReferenceImport" ADD CONSTRAINT "ReferenceImport_domain_nonempty_check" CHECK (
  length(btrim("domain")) > 0
);
ALTER TABLE "ReferenceImport" ADD CONSTRAINT "ReferenceImport_transformation_nonempty_check" CHECK (
  length(btrim("transformationVersion")) > 0
);

-- Imported reference entities are instance-wide and are not soft-deleted.
-- Custom household items set householdId, matching custom Food rows.
ALTER TABLE "ReferenceEntity" ADD CONSTRAINT "ReferenceEntity_household_scope_check" CHECK (
  (
    "householdId" IS NULL
    AND "deletedAt" IS NULL
  )
  OR (
    "householdId" IS NOT NULL
  )
);
ALTER TABLE "ReferenceEntity" ADD CONSTRAINT "ReferenceEntity_kind_nonempty_check" CHECK (
  length(btrim("entityKind")) > 0
);
ALTER TABLE "ReferenceEntity" ADD CONSTRAINT "ReferenceEntity_domain_nonempty_check" CHECK (
  length(btrim("domain")) > 0
);
ALTER TABLE "ReferenceEntity" ADD CONSTRAINT "ReferenceEntity_name_nonempty_check" CHECK (
  length(btrim("canonicalName")) > 0
);

ALTER TABLE "SourceRecord" ADD CONSTRAINT "SourceRecord_ids_nonempty_check" CHECK (
  length(btrim("sourceCode")) > 0
  AND length(btrim("sourceRecordId")) > 0
  AND length(btrim("entityKind")) > 0
  AND length(btrim("datasetVersion")) > 0
  AND length(btrim("rawName")) > 0
  AND length(btrim("transformationVersion")) > 0
);
ALTER TABLE "SourceRecord" ADD CONSTRAINT "SourceRecord_payload_hash_check" CHECK (
  "rawPayloadHash" IS NULL
  OR "rawPayloadHash" ~ '^[0-9a-f]{64}$'
);

ALTER TABLE "EntityIdentifier" ADD CONSTRAINT "EntityIdentifier_scheme_value_nonempty_check" CHECK (
  length(btrim("scheme")) > 0
  AND length(btrim("value")) > 0
);
ALTER TABLE "EntityIdentifier" ADD CONSTRAINT "EntityIdentifier_source_local_key_check" CHECK (
  (
    "sourceRecordId" IS NULL
    AND "sourceLocalKey" IS NULL
  )
  OR (
    "sourceRecordId" IS NOT NULL
    AND "sourceLocalKey" IS NOT NULL
    AND length(btrim("sourceLocalKey")) > 0
  )
);

ALTER TABLE "EntityAlias" ADD CONSTRAINT "EntityAlias_alias_nonempty_check" CHECK (
  length(btrim("alias")) > 0
  AND length(btrim("aliasType")) > 0
);
ALTER TABLE "EntityAlias" ADD CONSTRAINT "EntityAlias_source_local_key_check" CHECK (
  (
    "sourceRecordId" IS NULL
    AND "sourceLocalKey" IS NULL
  )
  OR (
    "sourceRecordId" IS NOT NULL
    AND "sourceLocalKey" IS NOT NULL
    AND length(btrim("sourceLocalKey")) > 0
  )
);

ALTER TABLE "ClassificationScheme" ADD CONSTRAINT "ClassificationScheme_code_nonempty_check" CHECK (
  length(btrim("code")) > 0
  AND length(btrim("domain")) > 0
  AND length(btrim("name")) > 0
);

ALTER TABLE "ClassificationTerm" ADD CONSTRAINT "ClassificationTerm_code_nonempty_check" CHECK (
  length(btrim("code")) > 0
  AND length(btrim("name")) > 0
);
ALTER TABLE "ClassificationTerm" ADD CONSTRAINT "ClassificationTerm_not_self_parent_check" CHECK (
  "parentTermId" IS NULL
  OR "parentTermId" <> "id"
);

ALTER TABLE "EntityClassification" ADD CONSTRAINT "EntityClassification_source_local_key_check" CHECK (
  (
    "sourceRecordId" IS NULL
    AND "sourceLocalKey" IS NULL
  )
  OR (
    "sourceRecordId" IS NOT NULL
    AND "sourceLocalKey" IS NOT NULL
    AND length(btrim("sourceLocalKey")) > 0
  )
);

ALTER TABLE "EntityRelationship" ADD CONSTRAINT "EntityRelationship_type_nonempty_check" CHECK (
  length(btrim("relationshipType")) > 0
);
ALTER TABLE "EntityRelationship" ADD CONSTRAINT "EntityRelationship_not_self_check" CHECK (
  "fromEntityId" <> "toEntityId"
);
ALTER TABLE "EntityRelationship" ADD CONSTRAINT "EntityRelationship_amount_range_check" CHECK (
  (
    "amountMin" IS NULL
    AND "amountMax" IS NULL
  )
  OR (
    "amountUnit" IS NOT NULL
    AND length(btrim("amountUnit")) > 0
    AND ("amountMin" IS NULL OR "amountMax" IS NULL OR "amountMin" <= "amountMax")
  )
);
ALTER TABLE "EntityRelationship" ADD CONSTRAINT "EntityRelationship_source_local_key_check" CHECK (
  (
    "sourceRecordId" IS NULL
    AND "sourceLocalKey" IS NULL
  )
  OR (
    "sourceRecordId" IS NOT NULL
    AND "sourceLocalKey" IS NOT NULL
    AND length(btrim("sourceLocalKey")) > 0
  )
);

ALTER TABLE "EntityClaim" ADD CONSTRAINT "EntityClaim_type_summary_nonempty_check" CHECK (
  length(btrim("claimType")) > 0
  AND length(btrim("summary")) > 0
);
ALTER TABLE "EntityClaim" ADD CONSTRAINT "EntityClaim_source_local_key_check" CHECK (
  (
    "sourceRecordId" IS NULL
    AND "sourceLocalKey" IS NULL
  )
  OR (
    "sourceRecordId" IS NOT NULL
    AND "sourceLocalKey" IS NOT NULL
    AND length(btrim("sourceLocalKey")) > 0
  )
);

ALTER TABLE "EntityMatchMember" ADD CONSTRAINT "EntityMatchMember_status_method_nonempty_check" CHECK (
  length(btrim("matchStatus")) > 0
  AND length(btrim("matchMethod")) > 0
  AND length(btrim("sourceCode")) > 0
);

-- Imported rows upsert by source-local key. Different sources may report
-- the same identifier or classification without colliding.
CREATE UNIQUE INDEX "EntityIdentifier_source_local_key"
  ON "EntityIdentifier" ("sourceRecordId", "sourceLocalKey")
  WHERE "sourceRecordId" IS NOT NULL;
CREATE UNIQUE INDEX "EntityIdentifier_custom_scheme_value_key"
  ON "EntityIdentifier" ("entityId", "scheme", "value")
  WHERE "sourceRecordId" IS NULL;

CREATE UNIQUE INDEX "EntityAlias_source_local_key"
  ON "EntityAlias" ("sourceRecordId", "sourceLocalKey")
  WHERE "sourceRecordId" IS NOT NULL;
CREATE UNIQUE INDEX "EntityAlias_custom_alias_locale_key"
  ON "EntityAlias" ("entityId", "alias", "aliasType", "locale")
  WHERE "sourceRecordId" IS NULL AND "locale" IS NOT NULL;
CREATE UNIQUE INDEX "EntityAlias_custom_alias_key"
  ON "EntityAlias" ("entityId", "alias", "aliasType")
  WHERE "sourceRecordId" IS NULL AND "locale" IS NULL;

CREATE UNIQUE INDEX "EntityClassification_unsourced_key"
  ON "EntityClassification" ("entityId", "termId")
  WHERE "sourceRecordId" IS NULL;
CREATE UNIQUE INDEX "EntityClassification_sourced_key"
  ON "EntityClassification" ("entityId", "termId", "sourceRecordId")
  WHERE "sourceRecordId" IS NOT NULL;
CREATE UNIQUE INDEX "EntityClassification_source_local_key"
  ON "EntityClassification" ("sourceRecordId", "sourceLocalKey")
  WHERE "sourceRecordId" IS NOT NULL;

CREATE UNIQUE INDEX "EntityRelationship_source_local_key"
  ON "EntityRelationship" ("sourceRecordId", "sourceLocalKey")
  WHERE "sourceRecordId" IS NOT NULL;
CREATE UNIQUE INDEX "EntityRelationship_custom_qualifier_key"
  ON "EntityRelationship" ("fromEntityId", "toEntityId", "relationshipType", "qualifier")
  WHERE "sourceRecordId" IS NULL AND "qualifier" IS NOT NULL;
CREATE UNIQUE INDEX "EntityRelationship_custom_key"
  ON "EntityRelationship" ("fromEntityId", "toEntityId", "relationshipType")
  WHERE "sourceRecordId" IS NULL AND "qualifier" IS NULL;

CREATE UNIQUE INDEX "EntityClaim_source_local_key"
  ON "EntityClaim" ("sourceRecordId", "sourceLocalKey")
  WHERE "sourceRecordId" IS NOT NULL;

-- A SourceRecord can belong to at most one confirmed match.
CREATE UNIQUE INDEX "EntityMatchMember_confirmed_source_record_key"
  ON "EntityMatchMember" ("sourceRecordId")
  WHERE "matchStatus" = 'confirmed';

CREATE OR REPLACE FUNCTION reference_entity_search_vector()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW."searchVector" := to_tsvector(
    'simple',
    coalesce(NEW."canonicalName", '') || ' ' ||
    coalesce(NEW."scientificName", '') || ' ' ||
    coalesce(NEW."description", '')
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER reference_entity_search_vector
BEFORE INSERT OR UPDATE OF "canonicalName", "scientificName", "description"
ON "ReferenceEntity"
FOR EACH ROW
EXECUTE FUNCTION reference_entity_search_vector();

-- Fresh databases currently record the applied Food Log Personal policy.
INSERT INTO "FoodLogAccessMigration" ("id", "policy", "cutoffAt", "appliedAt", "notes")
VALUES (
  gen_random_uuid(),
  'PERSONAL',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP,
  'Existing Food Log entries transitioned to Personal ownership of userId. New entries are Personal. Reverse or switch to HOUSEHOLD with the statements in docs/food-log-migration.md.'
);

-- Registry rows for the sources Vita already knows. No third-party dataset
-- is bundled. Credits match apps/web/src/lib/nutrition-data-credits.ts.
INSERT INTO "DataSource" (
  "id", "code", "domain", "displayName", "datasetUrl",
  "licenseName", "licenseUrl", "extraLicenseName", "extraLicenseUrl",
  "attributionText", "redistributionPolicy", "notes", "defaultPriority",
  "createdAt", "updatedAt"
) VALUES
(
  gen_random_uuid(),
  'USDA_FDC',
  'nutrition',
  'USDA FoodData Central',
  'https://fdc.nal.usda.gov/',
  'Public domain (CC0)',
  'https://creativecommons.org/publicdomain/zero/1.0/',
  NULL,
  NULL,
  'USDA FoodData Central is in the public domain (CC0).',
  'public_domain',
  'Vita transformed this data into its own format. Recipes, the pantry, and the food log read Vita’s tables.',
  10,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
),
(
  gen_random_uuid(),
  'CNF',
  'nutrition',
  'Canadian Nutrient File',
  'https://food-nutrition.canada.ca/cnf-fce/',
  'Open Government Licence - Canada',
  'https://open.canada.ca/en/open-government-licence-canada',
  NULL,
  NULL,
  'Canadian Nutrient File, Health Canada, 2026',
  'attribution_required',
  E'Contains information licensed under the Open Government Licence - Canada.\nVita is not endorsed by Health Canada.\nVita transformed this data into its own format. Recipes, the pantry, and the food log read Vita’s tables.',
  20,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
),
(
  gen_random_uuid(),
  'OPEN_FOOD_FACTS',
  'nutrition',
  'Open Food Facts',
  'https://world.openfoodfacts.org/data',
  'Open Database License 1.0',
  'https://opendatacommons.org/licenses/odbl/1-0/',
  'Database Contents License 1.0',
  'https://opendatacommons.org/licenses/dbcl/1-0/',
  'Open Food Facts and its contributors',
  'share_alike',
  E'The database is under the Open Database License 1.0. Individual contents are under the Database Contents License 1.0.\nVita does not import Open Food Facts images.\nVita transformed this data into its own format. Recipes, the pantry, and the food log read Vita’s tables.',
  30,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
),
(
  gen_random_uuid(),
  'VITA',
  'core',
  'Vita reference data',
  NULL,
  NULL,
  NULL,
  NULL,
  NULL,
  'Vita reference data',
  'unknown',
  'Vita’s own reference rows, written the same way as imported sources.',
  40,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
),
(
  gen_random_uuid(),
  'USER',
  'core',
  'Household custom items',
  NULL,
  NULL,
  NULL,
  NULL,
  NULL,
  'Household custom items',
  'no_redistribution',
  'Custom household catalog items. These rows are not an imported dataset.',
  100,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
);
