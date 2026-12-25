import {
  BadRequestException,
  ConflictException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import type {
  MealPlanEntryResponse,
  MealPlanRecipeSummary,
  MealSlotResponse,
} from '@vita/types';
import { rethrowAuthorizationChange } from '../../authorization/change-http.js';
import { rethrowPlatform } from '../../platform/platform-http.js';
import {
  ShoppingInputError,
  ShoppingItemNotFoundError,
  ShoppingListNotFoundError,
} from '../shopping/shopping.error.js';
import {
  MealPlanEntryNotFoundError,
  MealPlanInputError,
  MealSlotInUseError,
  MealSlotNotFoundError,
} from './meal-plan.error.js';
import type { MealPlanEntryRecord, MealSlotRecord } from './meal-plan.js';

export function rethrowMealPlan(error: unknown): never {
  if (error instanceof HttpException) {
    throw error;
  }
  if (
    error instanceof MealPlanInputError ||
    error instanceof ShoppingInputError
  ) {
    throw new BadRequestException(error.message);
  }
  if (error instanceof MealSlotInUseError) {
    throw new ConflictException(error.message);
  }
  if (
    error instanceof MealSlotNotFoundError ||
    error instanceof MealPlanEntryNotFoundError ||
    error instanceof ShoppingListNotFoundError ||
    error instanceof ShoppingItemNotFoundError
  ) {
    throw new NotFoundException(error.message);
  }
  rethrowAuthorizationChange(error);
  rethrowPlatform(error);
}

export function toSlotResponse(slot: MealSlotRecord): MealSlotResponse {
  return {
    id: slot.id,
    householdId: slot.householdId,
    name: slot.name,
    sortOrder: slot.sortOrder,
    createdById: slot.createdById,
    createdAt: slot.createdAt.toISOString(),
    updatedAt: slot.updatedAt.toISOString(),
  };
}

export function toEntryResponse(
  entry: MealPlanEntryRecord,
  recipes: ReadonlyMap<string, MealPlanRecipeSummary>,
): MealPlanEntryResponse {
  const recipe =
    entry.recipeId === null ? null : (recipes.get(entry.recipeId) ?? null);
  return {
    id: entry.id,
    householdId: entry.householdId,
    date: entry.date,
    slotId: entry.slotId,
    recipeId: entry.recipeId,
    recipe,
    title: entry.title,
    servings: entry.servings,
    note: entry.note,
    createdById: entry.createdById,
    createdAt: entry.createdAt.toISOString(),
    updatedAt: entry.updatedAt.toISOString(),
  };
}
