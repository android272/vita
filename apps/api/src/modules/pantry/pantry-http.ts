import {
  BadRequestException,
  ConflictException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import type {
  PantryItemResponse,
  PantryLocationResponse,
  PantryLocationTreeNode,
  PantryRollupResponse,
} from '@vita/types';
import { rethrowAuthorizationChange } from '../../authorization/change-http.js';
import { rethrowPlatform } from '../../platform/platform-http.js';
import {
  PantryCycleError,
  PantryInputError,
  PantryLocationNotFoundError,
  PantryLocationOccupiedError,
  PantryNotFoundError,
  PantryQuantityError,
  PantryUnitError,
} from './pantry.error.js';
import type {
  PantryItemRecord,
  PantryLocationNode,
  PantryLocationRecord,
} from './pantry.js';

export function rethrowPantry(error: unknown): never {
  if (error instanceof HttpException) {
    throw error;
  }
  if (
    error instanceof PantryInputError ||
    error instanceof PantryCycleError ||
    error instanceof PantryQuantityError ||
    error instanceof PantryUnitError
  ) {
    throw new BadRequestException(error.message);
  }
  if (error instanceof PantryLocationOccupiedError) {
    throw new ConflictException(error.message);
  }
  if (
    error instanceof PantryNotFoundError ||
    error instanceof PantryLocationNotFoundError
  ) {
    throw new NotFoundException(error.message);
  }
  rethrowAuthorizationChange(error);
  rethrowPlatform(error);
}

export function toLocationResponse(
  location: PantryLocationRecord,
): PantryLocationResponse {
  return {
    id: location.id,
    householdId: location.householdId,
    name: location.name,
    sortOrder: location.sortOrder,
    parentId: location.parentId,
    createdById: location.createdById,
    createdAt: location.createdAt.toISOString(),
    updatedAt: location.updatedAt.toISOString(),
  };
}

export function toLocationTree(
  nodes: readonly PantryLocationNode[],
): PantryLocationTreeNode[] {
  return nodes.map((node) => ({
    ...toLocationResponse(node),
    children: toLocationTree(node.children),
  }));
}

export function toItemResponse(item: PantryItemRecord): PantryItemResponse {
  return {
    id: item.id,
    householdId: item.householdId,
    locationId: item.locationId,
    locationName: item.locationName,
    foodId: item.foodId,
    name: item.name,
    nameKey: item.nameKey,
    groupKey: item.groupKey,
    quantity: item.quantity,
    unit: item.unit,
    expiresAt: item.expiresAt,
    lowStockThreshold: item.lowStockThreshold,
    categories: [...item.categories],
    createdById: item.createdById,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

export function toRollupResponse(
  rollup: PantryRollupResponse,
): PantryRollupResponse {
  return {
    ...rollup,
    categories: [...rollup.categories],
    locations: rollup.locations.map((location) => ({ ...location })),
  };
}
