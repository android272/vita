import { Injectable, type OnModuleInit } from '@nestjs/common';
import { AuthorizationService } from '../authorization/authorization.service.js';
import { FILE_READ_PERMISSION } from '../authorization/file-access.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { whereNotDeleted } from '../repository/where-active.js';
import { AuditResourceRegistry } from './audit-resource-registry.js';

/**
 * Core resource resolvers for files, catalog foods, users, and kitchen
 * records. Lookups re-run authorization and never return record content.
 */
@Injectable()
export class CoreAuditResources implements OnModuleInit {
  constructor(
    private readonly registry: AuditResourceRegistry,
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      resourceType: 'file',
      resolve: async (principal, resourceId) => {
        const row = await this.prisma.fileAsset.findFirst({
          where: { id: resourceId, ...whereNotDeleted() },
        });
        if (row === null) {
          const existing = await this.prisma.fileAsset.findUnique({
            where: { id: resourceId },
          });
          return {
            status: existing === null ? 'unavailable' : 'deleted',
            href: null,
          };
        }
        const decision = await this.authorization.authorizeFileAccess(
          principal,
          {
            permission: FILE_READ_PERMISSION,
            asset: {
              assetId: row.id,
              householdId: row.householdId,
              userId: row.userId,
            },
          },
        );
        if (!decision.allowed) {
          return { status: 'unauthorized', href: null };
        }
        return { status: 'available', href: `/files/${row.id}` };
      },
    });

    this.registry.register({
      resourceType: 'reference-entity',
      resolve: async (principal, resourceId) => {
        if (principal.activeHouseholdId === null) {
          return { status: 'unauthorized', href: null };
        }
        const visible = await this.prisma.referenceEntity.findFirst({
          where: {
            id: resourceId,
            ...whereNotDeleted(),
            OR: [
              { householdId: principal.activeHouseholdId },
              { householdId: null },
            ],
          },
        });
        if (visible === null) {
          const existing = await this.prisma.referenceEntity.findUnique({
            where: { id: resourceId },
          });
          if (existing === null) {
            return { status: 'unavailable', href: null };
          }
          if (existing.deletedAt !== null) {
            return { status: 'deleted', href: null };
          }
          return { status: 'unauthorized', href: null };
        }
        return { status: 'available', href: null };
      },
    });

    this.registry.register({
      resourceType: 'food',
      resolve: async (principal, resourceId) => {
        if (principal.activeHouseholdId === null) {
          return { status: 'unauthorized', href: null };
        }
        const visible = await this.prisma.referenceEntity.findFirst({
          where: {
            id: resourceId,
            entityKind: 'food',
            foodProfile: { isNot: null },
            ...whereNotDeleted(),
            OR: [
              { householdId: principal.activeHouseholdId },
              { householdId: null },
            ],
          },
        });
        if (visible === null) {
          const existing = await this.prisma.referenceEntity.findUnique({
            where: { id: resourceId },
          });
          if (existing === null) {
            return { status: 'unavailable', href: null };
          }
          if (existing.deletedAt !== null) {
            return { status: 'deleted', href: null };
          }
          return { status: 'unauthorized', href: null };
        }
        return { status: 'available', href: `/foods/${visible.id}` };
      },
    });

    this.registry.register({
      resourceType: 'user',
      resolve: async (principal, resourceId) => {
        if (principal.userId === null) {
          return { status: 'unauthorized', href: null };
        }
        const user = await this.prisma.user.findUnique({
          where: { id: resourceId },
        });
        if (user === null) {
          return { status: 'unavailable', href: null };
        }
        if (principal.userId !== resourceId) {
          const actor = await this.prisma.user.findUnique({
            where: { id: principal.userId },
          });
          if (actor?.role !== 'ADMIN') {
            return { status: 'unauthorized', href: null };
          }
        }
        return { status: 'available', href: '/users' };
      },
    });

    this.registry.register({
      resourceType: 'recipe',
      resolve: async (principal, resourceId) =>
        this.householdRow(
          principal,
          resourceId,
          'recipe',
          (id, householdId) =>
            this.prisma.recipe.findFirst({
              where: { id, householdId, ...whereNotDeleted() },
            }),
          (id) => this.prisma.recipe.findUnique({ where: { id } }),
          (id) => `/recipes/${id}`,
          'recipes',
          'recipes:read',
        ),
    });

    this.registry.register({
      resourceType: 'pantry-item',
      resolve: async (principal, resourceId) =>
        this.householdRow(
          principal,
          resourceId,
          'pantry-item',
          (id, householdId) =>
            this.prisma.pantryItem.findFirst({
              where: { id, householdId, ...whereNotDeleted() },
            }),
          (id) => this.prisma.pantryItem.findUnique({ where: { id } }),
          () => '/pantry',
          'pantry',
          'pantry:read',
        ),
    });

    this.registry.register({
      resourceType: 'pantry-location',
      resolve: async (principal, resourceId) =>
        this.householdRow(
          principal,
          resourceId,
          'pantry-location',
          (id, householdId) =>
            this.prisma.pantryLocation.findFirst({
              where: { id, householdId, ...whereNotDeleted() },
            }),
          (id) => this.prisma.pantryLocation.findUnique({ where: { id } }),
          () => '/pantry',
          'pantry',
          'pantry:read',
        ),
    });

    this.registry.register({
      resourceType: 'meal-plan-entry',
      resolve: async (principal, resourceId) =>
        this.householdRow(
          principal,
          resourceId,
          'meal-plan-entry',
          (id, householdId) =>
            this.prisma.mealPlanEntry.findFirst({
              where: { id, householdId, ...whereNotDeleted() },
            }),
          (id) => this.prisma.mealPlanEntry.findUnique({ where: { id } }),
          () => '/meal-plan',
          'meal-planning',
          'meal_plan:read',
        ),
    });

    this.registry.register({
      resourceType: 'meal-slot',
      resolve: async (principal, resourceId) =>
        this.householdRow(
          principal,
          resourceId,
          'meal-slot',
          (id, householdId) =>
            this.prisma.mealSlot.findFirst({
              where: { id, householdId, ...whereNotDeleted() },
            }),
          (id) => this.prisma.mealSlot.findUnique({ where: { id } }),
          () => '/meal-plan',
          'meal-planning',
          'meal_plan:read',
        ),
    });

    this.registry.register({
      resourceType: 'shopping-list',
      resolve: async (principal, resourceId) =>
        this.householdRow(
          principal,
          resourceId,
          'shopping-list',
          (id, householdId) =>
            this.prisma.shoppingList.findFirst({
              where: { id, householdId, ...whereNotDeleted() },
            }),
          (id) => this.prisma.shoppingList.findUnique({ where: { id } }),
          (id) => `/shopping/lists/${id}`,
          'shopping',
          'shopping:read',
        ),
    });

    this.registry.register({
      resourceType: 'shopping-item',
      resolve: async (principal, resourceId) => {
        const householdId = principal.activeHouseholdId;
        if (principal.userId === null || householdId === null) {
          return { status: 'unauthorized', href: null };
        }
        const allowed = await this.authorization.authorize(
          {
            userId: principal.userId,
            householdId,
            moduleId: 'shopping',
            permission: 'shopping:read',
          },
          { activeHouseholdId: householdId },
        );
        if (!allowed.allowed) {
          return { status: 'unauthorized', href: null };
        }
        const item = await this.prisma.shoppingItem.findFirst({
          where: { id: resourceId, householdId, ...whereNotDeleted() },
          include: { visibleUsers: true },
        });
        if (item === null) {
          const existing = await this.prisma.shoppingItem.findUnique({
            where: { id: resourceId },
          });
          return {
            status: existing === null ? 'unavailable' : 'deleted',
            href: null,
          };
        }
        if (!canSeeShopping(item, principal.userId)) {
          return { status: 'unauthorized', href: null };
        }
        return {
          status: 'available',
          href: `/shopping/lists/${item.listId}`,
        };
      },
    });

    this.registry.register({
      resourceType: 'food-log-entry',
      resolve: async (principal, resourceId) =>
        this.householdRow(
          principal,
          resourceId,
          'food-log-entry',
          (id, householdId) =>
            this.prisma.foodLogEntry.findFirst({
              where: { id, householdId, ...whereNotDeleted() },
            }),
          (id) => this.prisma.foodLogEntry.findUnique({ where: { id } }),
          () => '/food-log',
          'food-log',
          'food_log:read',
        ),
    });

    this.registry.register({
      resourceType: 'sample-note',
      resolve: async (principal, resourceId) =>
        this.householdRow(
          principal,
          resourceId,
          'sample-note',
          (id, householdId) =>
            this.prisma.sampleNote.findFirst({
              where: { id, householdId, ...whereNotDeleted() },
            }),
          (id) => this.prisma.sampleNote.findUnique({ where: { id } }),
          () => '/sample',
          'sample',
          'sample:read',
        ),
    });

    this.registry.register({
      resourceType: 'module',
      resolve: async (principal, _resourceId) => {
        if (principal.userId === null) {
          return { status: 'unauthorized', href: null };
        }
        const actor = await this.prisma.user.findUnique({
          where: { id: principal.userId },
        });
        if (actor?.role !== 'ADMIN') {
          return { status: 'unauthorized', href: null };
        }
        return { status: 'available', href: '/settings' };
      },
    });
  }

  private async householdRow(
    principal: { userId: string | null; activeHouseholdId: string | null },
    resourceId: string,
    _resourceType: string,
    findActive: (
      id: string,
      householdId: string,
    ) => Promise<{ id: string } | null>,
    findAny: (id: string) => Promise<{
      id: string;
      deletedAt: Date | null;
      householdId: string;
    } | null>,
    hrefFor: (id: string) => string,
    moduleId: string,
    permission: string,
  ): Promise<{
    status: 'available' | 'deleted' | 'unauthorized' | 'unavailable';
    href: string | null;
  }> {
    const householdId = principal.activeHouseholdId;
    if (principal.userId === null || householdId === null) {
      return { status: 'unauthorized', href: null };
    }
    const allowed = await this.authorization.authorize(
      {
        userId: principal.userId,
        householdId,
        moduleId,
        permission,
      },
      { activeHouseholdId: householdId },
    );
    if (!allowed.allowed) {
      return { status: 'unauthorized', href: null };
    }
    const active = await findActive(resourceId, householdId);
    if (active !== null) {
      return { status: 'available', href: hrefFor(active.id) };
    }
    const existing = await findAny(resourceId);
    if (existing === null) {
      return { status: 'unavailable', href: null };
    }
    if (existing.householdId !== householdId) {
      return { status: 'unauthorized', href: null };
    }
    if (existing.deletedAt !== null) {
      return { status: 'deleted', href: null };
    }
    return { status: 'unavailable', href: null };
  }
}

function canSeeShopping(
  item: {
    visibility: string;
    createdBy: string | null;
    visibleUsers: { userId: string }[];
  },
  userId: string,
): boolean {
  if (item.visibility === 'HOUSEHOLD') {
    return true;
  }
  if (item.createdBy === userId) {
    return true;
  }
  if (item.visibility === 'SELECTED_USERS') {
    return item.visibleUsers.some((row) => row.userId === userId);
  }
  return false;
}
