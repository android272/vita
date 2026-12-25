-- Core v2 Step 7: privacy notifications.
-- Queued rows store identifiers. Delivery rebuilds preview text after
-- a fresh authorization check. Titles and record bodies are not stored.

CREATE TYPE "NotificationStatus" AS ENUM ('QUEUED', 'DELIVERED', 'DROPPED');
CREATE TYPE "NotificationDeliveryKind" AS ENUM ('FULL', 'DISCREET');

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

CREATE UNIQUE INDEX "Notification_recipientUserId_eventId_key" ON "Notification"("recipientUserId", "eventId");
CREATE INDEX "Notification_recipientUserId_createdAt_idx" ON "Notification"("recipientUserId", "createdAt");
CREATE INDEX "Notification_householdId_idx" ON "Notification"("householdId");
CREATE INDEX "Notification_deletedAt_idx" ON "Notification"("deletedAt");

ALTER TABLE "Notification" ADD CONSTRAINT "Notification_recipientUserId_fkey" FOREIGN KEY ("recipientUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;
