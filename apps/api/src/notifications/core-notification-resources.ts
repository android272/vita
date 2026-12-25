import { Injectable, type OnModuleInit } from '@nestjs/common';
import type {
  HouseholdRecordVisibility,
  OwnershipScope,
  RecordSensitivity,
} from '@vita/contracts';
import {
  FOOD_LOG_ENTRY_RESOURCE,
  MEAL_PLAN_ENTRY_RESOURCE,
  PANTRY_ITEM_RESOURCE,
  RECIPE_RESOURCE,
  foodLogRecordOwnership,
  householdRecordOwnership,
} from '../authorization/kitchen-record-access.js';
import { SHOPPING_ITEM_RESOURCE } from '../authorization/shopping-visibility.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { whereNotDeleted } from '../repository/where-active.js';
import { NotificationResourceRegistry } from './notification-resource-registry.js';
import type { NotificationResourceSnapshot } from './notification-types.js';

const SAMPLE_NOTE_RESOURCE = 'sample-note';

/**
 * Load current kitchen and sample rows for delivery-time authorization.
 * Lookups return ownership facts and a title candidate. Delivery decides
 * whether that title may appear.
 */
@Injectable()
export class CoreNotificationResources implements OnModuleInit {
  constructor(
    private readonly registry: NotificationResourceRegistry,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      resourceType: RECIPE_RESOURCE,
      load: async (householdId, resourceId) => {
        const row = await this.prisma.recipe.findFirst({
          where: { id: resourceId, householdId, ...whereNotDeleted() },
        });
        return row === null
          ? null
          : householdSnapshot({
              resourceType: RECIPE_RESOURCE,
              resourceId: row.id,
              householdId: row.householdId,
              title: row.title,
              href: `/recipes/${row.id}`,
              createdById: row.createdById,
              visibility: row.visibility,
              privacyControllerUserId: row.privacyControllerUserId,
              sensitivity: row.sensitivity,
            });
      },
    });

    this.registry.register({
      resourceType: PANTRY_ITEM_RESOURCE,
      load: async (householdId, resourceId) => {
        const row = await this.prisma.pantryItem.findFirst({
          where: { id: resourceId, householdId, ...whereNotDeleted() },
        });
        return row === null
          ? null
          : householdSnapshot({
              resourceType: PANTRY_ITEM_RESOURCE,
              resourceId: row.id,
              householdId: row.householdId,
              title: row.name,
              href: '/pantry',
              createdById: row.createdById,
              visibility: row.visibility,
              privacyControllerUserId: row.privacyControllerUserId,
              sensitivity: row.sensitivity,
            });
      },
    });

    this.registry.register({
      resourceType: MEAL_PLAN_ENTRY_RESOURCE,
      load: async (householdId, resourceId) => {
        const row = await this.prisma.mealPlanEntry.findFirst({
          where: { id: resourceId, householdId, ...whereNotDeleted() },
        });
        return row === null
          ? null
          : householdSnapshot({
              resourceType: MEAL_PLAN_ENTRY_RESOURCE,
              resourceId: row.id,
              householdId: row.householdId,
              title: row.title,
              href: '/meal-plan',
              createdById: row.createdById,
              visibility: row.visibility,
              privacyControllerUserId: row.privacyControllerUserId,
              sensitivity: row.sensitivity,
            });
      },
    });

    this.registry.register({
      resourceType: SHOPPING_ITEM_RESOURCE,
      load: async (householdId, resourceId) => {
        const row = await this.prisma.shoppingItem.findFirst({
          where: { id: resourceId, householdId, ...whereNotDeleted() },
          include: { visibleUsers: true },
        });
        if (row === null) {
          return null;
        }
        return householdSnapshot({
          resourceType: SHOPPING_ITEM_RESOURCE,
          resourceId: row.id,
          householdId: row.householdId,
          title: row.name,
          href: `/shopping/lists/${row.listId}`,
          createdById: row.createdBy,
          visibility: row.visibility,
          privacyControllerUserId: row.privacyControllerUserId ?? row.createdBy,
          selectedUserIds: row.visibleUsers.map((entry) => entry.userId),
          sensitivity: row.sensitivity,
        });
      },
    });

    this.registry.register({
      resourceType: FOOD_LOG_ENTRY_RESOURCE,
      load: async (householdId, resourceId) => {
        const row = await this.prisma.foodLogEntry.findFirst({
          where: { id: resourceId, householdId, ...whereNotDeleted() },
        });
        if (row === null) {
          return null;
        }
        return {
          resourceType: FOOD_LOG_ENTRY_RESOURCE,
          resourceId: row.id,
          householdId: row.householdId,
          title: row.title,
          href: '/food-log',
          ownership: foodLogRecordOwnership({
            id: row.id,
            householdId: row.householdId,
            userId: row.userId,
            ownershipScope: row.ownershipScope,
            sensitivity: row.sensitivity,
          }),
          sensitivity: row.sensitivity,
          visibility: null,
          ownershipScope: row.ownershipScope,
        };
      },
    });

    this.registry.register({
      resourceType: SAMPLE_NOTE_RESOURCE,
      load: async (householdId, resourceId) => {
        const row = await this.prisma.sampleNote.findFirst({
          where: { id: resourceId, householdId, ...whereNotDeleted() },
        });
        return row === null
          ? null
          : householdSnapshot({
              resourceType: SAMPLE_NOTE_RESOURCE,
              resourceId: row.id,
              householdId: row.householdId,
              title: row.title,
              href: `/sample/notes/${row.id}`,
              createdById: row.createdById,
              visibility: row.visibility,
              privacyControllerUserId: row.privacyControllerUserId,
              sensitivity: row.sensitivity,
            });
      },
    });
  }
}

function householdSnapshot(input: {
  resourceType: string;
  resourceId: string;
  householdId: string;
  title: string | null;
  href: string;
  createdById?: string | null;
  visibility: HouseholdRecordVisibility;
  privacyControllerUserId?: string | null;
  selectedUserIds?: readonly string[];
  sensitivity: RecordSensitivity;
}): NotificationResourceSnapshot {
  const ownership = householdRecordOwnership({
    id: input.resourceId,
    householdId: input.householdId,
    createdById: input.createdById ?? null,
    visibility: input.visibility,
    privacyControllerUserId: input.privacyControllerUserId ?? null,
    ...(input.selectedUserIds === undefined
      ? {}
      : { selectedUserIds: input.selectedUserIds }),
    sensitivity: input.sensitivity,
  });
  const ownershipScope: OwnershipScope = 'HOUSEHOLD';
  return {
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    householdId: input.householdId,
    title: input.title,
    href: input.href,
    ownership,
    sensitivity: input.sensitivity,
    visibility: input.visibility,
    ownershipScope,
  };
}
