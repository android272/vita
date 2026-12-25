import {
  BadRequestException,
  HttpException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import type {
  FoodLogEntryResponse,
  FoodLogFoodSummary,
  FoodLogPhoto,
  FoodLogRecipeSummary,
} from '@vita/types';
import { rethrowFile } from '../../files/file-asset-http.js';
import { FileAssetInputError } from '../../files/file-asset-http.js';
import {
  FileAssetNotFoundError,
  FileAssetStateError,
} from '../../files/file-asset.repository.js';
import { UnsafeStorageKeyError } from '../../files/file-storage.js';
import { FileAssetRejectedError } from '../../files/image-bytes.js';
import { rethrowPlatform } from '../../platform/platform-http.js';
import { SensitivityChangeError } from '../../sensitivity/sensitivity-rule.js';
import {
  FoodLogEntryNotFoundError,
  FoodLogInputError,
  FoodLogPhotoCleanupError,
  FoodLogPhotoMissingError,
  FoodLogPhotoNotFoundError,
} from './food-log.error.js';
import type { FoodLogEntryRecord } from './food-log.js';
import { redactFoodLogSnapshot } from './food-log-redact.js';

export function rethrowFoodLog(error: unknown): never {
  if (error instanceof HttpException) {
    throw error;
  }
  if (
    error instanceof FoodLogInputError ||
    error instanceof SensitivityChangeError
  ) {
    throw new BadRequestException(error.message);
  }
  if (
    error instanceof FoodLogEntryNotFoundError ||
    error instanceof FoodLogPhotoNotFoundError
  ) {
    throw new NotFoundException(error.message);
  }
  if (
    error instanceof FoodLogPhotoMissingError ||
    error instanceof FoodLogPhotoCleanupError
  ) {
    throw new InternalServerErrorException(error.message);
  }
  if (isFileError(error)) {
    rethrowFile(error);
  }
  rethrowPlatform(error);
}

export function toEntryResponse(
  entry: FoodLogEntryRecord,
  photo: FoodLogPhoto | null,
  recipes: ReadonlyMap<string, FoodLogRecipeSummary>,
  foods: ReadonlyMap<string, FoodLogFoodSummary>,
  visibleRecipeIds: ReadonlySet<string> = new Set(
    entry.recipeId === null ? [] : [entry.recipeId],
  ),
  visibleFoodIds: ReadonlySet<string> = new Set(
    entry.foodId === null ? [] : [entry.foodId],
  ),
): FoodLogEntryResponse {
  const redacted = redactFoodLogSnapshot(entry, {
    recipeVisible:
      entry.recipeId === null || visibleRecipeIds.has(entry.recipeId),
    foodVisible: entry.foodId === null || visibleFoodIds.has(entry.foodId),
  });
  const recipe =
    redacted.recipeId === null
      ? null
      : (recipes.get(redacted.recipeId) ?? null);
  const food =
    redacted.foodId === null ? null : (foods.get(redacted.foodId) ?? null);
  return {
    id: redacted.id,
    householdId: redacted.householdId,
    userId: redacted.userId,
    eatenAt: redacted.eatenAt.toISOString(),
    recipeId: redacted.recipeId,
    recipe,
    foodId: redacted.foodId,
    food,
    title: redacted.title,
    servings: redacted.servings,
    quantity: redacted.quantity,
    unit: redacted.unit,
    photo,
    note: redacted.note,
    nutrition: redacted.nutritionSnapshot,
    createdAt: redacted.createdAt.toISOString(),
    updatedAt: redacted.updatedAt.toISOString(),
  };
}

function isFileError(error: unknown): boolean {
  return (
    error instanceof FileAssetNotFoundError ||
    error instanceof FileAssetStateError ||
    error instanceof FileAssetRejectedError ||
    error instanceof FileAssetInputError ||
    error instanceof UnsafeStorageKeyError
  );
}
