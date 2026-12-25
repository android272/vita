import {
  BadRequestException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import type { ShoppingItemResponse, ShoppingListResponse } from '@vita/types';
import { rethrowAuthorizationChange } from '../../authorization/change-http.js';
import { rethrowPlatform } from '../../platform/platform-http.js';
import {
  ShoppingInputError,
  ShoppingItemNotFoundError,
  ShoppingListNotFoundError,
} from './shopping.error.js';
import type { ShoppingItemRecord, ShoppingListRecord } from './shopping.js';

export function rethrowShopping(error: unknown): never {
  if (error instanceof HttpException) {
    throw error;
  }
  if (error instanceof ShoppingInputError) {
    throw new BadRequestException(error.message);
  }
  if (
    error instanceof ShoppingListNotFoundError ||
    error instanceof ShoppingItemNotFoundError
  ) {
    throw new NotFoundException(error.message);
  }
  rethrowAuthorizationChange(error);
  rethrowPlatform(error);
}

export function toListResponse(list: ShoppingListRecord): ShoppingListResponse {
  return {
    id: list.id,
    householdId: list.householdId,
    name: list.name,
    createdById: list.createdById,
    createdAt: list.createdAt.toISOString(),
    updatedAt: list.updatedAt.toISOString(),
  };
}

export function toItemResponse(item: ShoppingItemRecord): ShoppingItemResponse {
  return {
    id: item.id,
    householdId: item.householdId,
    listId: item.listId,
    foodId: item.foodId,
    name: item.name,
    nameKey: item.nameKey,
    quantity: item.quantity,
    unit: item.unit,
    checked: item.checked,
    checkedBy: item.checkedBy,
    checkedAt: item.checkedAt === null ? null : item.checkedAt.toISOString(),
    source: item.source,
    sourceModule: item.sourceModule,
    store: item.store,
    category: item.category,
    visibility: item.visibility,
    visibleUserIds: [...item.visibleUserIds],
    createdBy: item.createdBy,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}
