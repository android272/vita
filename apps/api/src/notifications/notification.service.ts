import { Injectable } from '@nestjs/common';
import type { NotificationPreviewKind } from '@vita/contracts';
import { AuthorizationService } from '../authorization/authorization.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ModuleRegistryService } from '../registry/module-registry.service.js';
import { whereNotDeleted } from '../repository/where-active.js';
import { buildNotificationPreview } from './notification-preview.js';
import { NotificationResourceRegistry } from './notification-resource-registry.js';
import type {
  DeliveredNotification,
  ModulePrivacyFlags,
  NotificationEnqueueInput,
  NotificationListResponse,
  NotificationResourceSnapshot,
} from './notification-types.js';

export class NotificationEnqueueError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotificationEnqueueError';
  }
}

/**
 * Core notification delivery. Queued rows store identifiers. Every list or
 * delivery re-authorizes against current permissions, ownership, sharing,
 * privacy-controller rules, and sensitivity. Audit recording is separate
 * and is not affected by notification delivery.
 */
@Injectable()
export class NotificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
    private readonly registry: ModuleRegistryService,
    private readonly resources: NotificationResourceRegistry,
  ) {}

  async enqueue(input: NotificationEnqueueInput): Promise<{ id: string }> {
    const recipientUserId = requireId(input.recipientUserId, 'recipientUserId');
    const householdId = requireId(input.householdId, 'householdId');
    const moduleId = requireId(input.moduleId, 'moduleId');
    const permission = requireId(input.permission, 'permission');
    const eventName = requireId(input.eventName, 'eventName');
    const eventId = requireId(input.eventId, 'eventId');
    this.requireEligible(moduleId, eventName);

    const existing = await this.prisma.notification.findUnique({
      where: {
        recipientUserId_eventId: { recipientUserId, eventId },
      },
    });
    if (existing !== null && existing.deletedAt === null) {
      return { id: existing.id };
    }

    const created = await this.prisma.notification.create({
      data: {
        recipientUserId,
        householdId,
        moduleId,
        permission,
        eventName,
        eventId,
        resourceType: optionalId(input.resourceType),
        resourceId: optionalId(input.resourceId),
      },
    });
    return { id: created.id };
  }

  /**
   * Re-authorize every stored notification for this recipient and return
   * only the previews that may be shown now.
   */
  async listForRecipient(
    recipientUserId: string,
    householdId: string,
  ): Promise<NotificationListResponse> {
    const rows = await this.prisma.notification.findMany({
      where: {
        recipientUserId,
        householdId,
        ...whereNotDeleted(),
      },
      orderBy: { createdAt: 'desc' },
    });
    const notifications: DeliveredNotification[] = [];
    for (const row of rows) {
      const delivered = await this.deliverRow(
        row,
        recipientUserId,
        householdId,
      );
      if (delivered !== null) {
        notifications.push(delivered);
      }
    }
    return { notifications };
  }

  private async deliverRow(
    row: {
      id: string;
      recipientUserId: string;
      householdId: string;
      moduleId: string;
      permission: string;
      eventName: string;
      resourceType: string | null;
      resourceId: string | null;
      createdAt: Date;
    },
    recipientUserId: string,
    householdId: string,
  ): Promise<DeliveredNotification | null> {
    if (
      row.recipientUserId !== recipientUserId ||
      row.householdId !== householdId
    ) {
      return null;
    }

    const moduleEnabled = await this.isModuleEnabled(row.moduleId);
    const privacy = await this.privacyFlags(
      recipientUserId,
      householdId,
      row.moduleId,
    );
    const snapshot = await this.loadSnapshot(row);
    if (row.resourceType !== null && snapshot === null) {
      await this.mark(row.id, 'DROPPED', null);
      return null;
    }

    const authorized = await this.isAuthorized(
      recipientUserId,
      householdId,
      row.moduleId,
      row.permission,
      snapshot,
    );
    const previewKind = this.previewKind(row.moduleId, row.eventName);
    const moduleName = this.moduleName(row.moduleId);
    const preview = buildNotificationPreview({
      authorized,
      moduleEnabled,
      hidden: privacy.hidden,
      locked: privacy.locked,
      sensitivity: snapshot?.sensitivity ?? 'STANDARD',
      visibility: snapshot?.visibility ?? null,
      ownershipScope: snapshot?.ownershipScope ?? null,
      preview: previewKind,
      moduleName,
      recordTitle: snapshot?.title ?? null,
    });

    if (preview.outcome === 'drop') {
      await this.mark(row.id, 'DROPPED', null);
      return null;
    }

    await this.mark(row.id, 'DELIVERED', preview.deliveryKind);
    const namedModule = privacy.hidden ? null : row.moduleId;
    const href =
      privacy.hidden || privacy.locked ? null : (snapshot?.href ?? null);
    return {
      id: row.id,
      title: preview.title,
      body: preview.body,
      discreet: preview.discreet,
      moduleId: namedModule,
      href,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private requireEligible(moduleId: string, eventName: string): void {
    const manifest = this.registry.manifestOf(moduleId);
    const declared = manifest.notifications.events.some(
      (event) => event.name === eventName,
    );
    if (!declared) {
      throw new NotificationEnqueueError(
        `Event ${eventName} is not eligible for notifications on module ${moduleId}.`,
      );
    }
  }

  private previewKind(
    moduleId: string,
    eventName: string,
  ): NotificationPreviewKind {
    const manifest = this.registry.manifestOf(moduleId);
    const match = manifest.notifications.events.find(
      (event) => event.name === eventName,
    );
    return match?.preview ?? 'identifiers-only';
  }

  private moduleName(moduleId: string): string {
    try {
      return this.registry.manifestOf(moduleId).name;
    } catch {
      return 'Vita';
    }
  }

  private async isModuleEnabled(moduleId: string): Promise<boolean> {
    try {
      const summary = await this.registry.get(moduleId);
      return summary.enabled;
    } catch {
      return false;
    }
  }

  private async privacyFlags(
    userId: string,
    householdId: string,
    moduleId: string,
  ): Promise<ModulePrivacyFlags> {
    const row = await this.prisma.userModulePrivacy.findUnique({
      where: {
        userId_householdId_moduleId: { userId, householdId, moduleId },
      },
    });
    return {
      locked: row?.locked === true,
      hidden: row?.hidden === true,
    };
  }

  private async loadSnapshot(row: {
    householdId: string;
    resourceType: string | null;
    resourceId: string | null;
  }): Promise<NotificationResourceSnapshot | null> {
    if (row.resourceType === null || row.resourceId === null) {
      return null;
    }
    const resolver = this.resources.get(row.resourceType);
    if (resolver === undefined) {
      return null;
    }
    return resolver.load(row.householdId, row.resourceId);
  }

  private async isAuthorized(
    userId: string,
    householdId: string,
    moduleId: string,
    permission: string,
    snapshot: NotificationResourceSnapshot | null,
  ): Promise<boolean> {
    const decision = await this.authorization.authorize(
      {
        userId,
        householdId,
        moduleId,
        permission,
        ...(snapshot === null
          ? {}
          : {
              resource: {
                type: snapshot.resourceType,
                id: snapshot.resourceId,
              },
              ownership: snapshot.ownership,
              sensitivity: snapshot.sensitivity,
            }),
      },
      { activeHouseholdId: householdId },
    );
    return decision.allowed;
  }

  private async mark(
    id: string,
    status: 'DELIVERED' | 'DROPPED',
    deliveryKind: 'FULL' | 'DISCREET' | null,
  ): Promise<void> {
    await this.prisma.notification.update({
      where: { id },
      data: {
        status,
        deliveryKind,
        deliveredAt: status === 'DELIVERED' ? new Date() : null,
      },
    });
  }
}

function requireId(value: string, field: string): string {
  const trimmed = value.trim();
  if (trimmed === '') {
    throw new NotificationEnqueueError(`${field} is required.`);
  }
  return trimmed;
}

function optionalId(value: string | undefined): string | null {
  if (value === undefined) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}
