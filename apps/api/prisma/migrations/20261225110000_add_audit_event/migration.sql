-- Core v2 Step 2: mandatory append-only audit log.
-- UPDATE and DELETE are rejected by trigger. A server operator with
-- direct database access is outside application audit visibility.

-- CreateEnum
CREATE TYPE "AuditActorKind" AS ENUM ('USER', 'SYSTEM');

-- CreateEnum
CREATE TYPE "AuditContext" AS ENUM ('DIRECT', 'AUTOMATED', 'INTEGRATION', 'ADMIN');

-- CreateEnum
CREATE TYPE "AuditOutcome" AS ENUM ('SUCCESS', 'DENIED');

-- CreateEnum
CREATE TYPE "AuditSensitivity" AS ENUM ('STANDARD', 'SENSITIVE');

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
