import type {
  HouseholdRecordVisibility,
  NotificationPreviewKind,
  OwnershipScope,
  RecordOwnership,
  RecordSensitivity,
} from '@vita/contracts';

export const DISCREET_NOTIFICATION_TITLE = 'Vita';
export const DISCREET_NOTIFICATION_BODY =
  'You have a new notification. Open Vita for details.';

export type NotificationStatus = 'QUEUED' | 'DELIVERED' | 'DROPPED';
export type NotificationDeliveryKind = 'FULL' | 'DISCREET';

export interface NotificationEnqueueInput {
  recipientUserId: string;
  householdId: string;
  moduleId: string;
  permission: string;
  eventName: string;
  eventId: string;
  resourceType?: string;
  resourceId?: string;
}

export interface NotificationResourceSnapshot {
  resourceType: string;
  resourceId: string;
  householdId: string;
  title: string | null;
  href: string | null;
  ownership: RecordOwnership;
  sensitivity: RecordSensitivity;
  visibility: HouseholdRecordVisibility | null;
  ownershipScope: OwnershipScope;
}

export interface NotificationResourceResolver {
  resourceType: string;
  load(
    householdId: string,
    resourceId: string,
  ): Promise<NotificationResourceSnapshot | null>;
}

export interface ModulePrivacyFlags {
  locked: boolean;
  hidden: boolean;
}

export interface NotificationPreviewInput {
  authorized: boolean;
  moduleEnabled: boolean;
  hidden: boolean;
  locked: boolean;
  sensitivity: RecordSensitivity;
  visibility: HouseholdRecordVisibility | null;
  ownershipScope: OwnershipScope | null;
  preview: NotificationPreviewKind;
  moduleName: string;
  recordTitle: string | null;
}

export interface NotificationPreview {
  outcome: 'drop' | 'full' | 'discreet';
  deliveryKind: NotificationDeliveryKind | null;
  title: string;
  body: string;
  discreet: boolean;
}

export interface DeliveredNotification {
  id: string;
  title: string;
  body: string;
  discreet: boolean;
  moduleId: string | null;
  href: string | null;
  createdAt: string;
}

export interface NotificationListResponse {
  notifications: DeliveredNotification[];
}
