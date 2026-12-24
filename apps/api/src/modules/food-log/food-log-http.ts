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
import {
  FoodLogEntryNotFoundError,
  FoodLogInputError,
  FoodLogPhotoCleanupError,
  FoodLogPhotoMissingError,
  FoodLogPhotoNotFoundError,
} from './food-log.error.js';
import type { FoodLogEntryRecord } from './food-log.js';

export function rethrowFoodLog(error: unknown): never {
  if (error instanceof HttpException) {
    throw error;
  }
  if (error instanceof FoodLogInputError) {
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
): FoodLogEntryResponse {
  const recipe =
    entry.recipeId === null ? null : (recipes.get(entry.recipeId) ?? null);
  const food = entry.foodId === null ? null : (foods.get(entry.foodId) ?? null);
  return {
    id: entry.id,
    householdId: entry.householdId,
    userId: entry.userId,
    eatenAt: entry.eatenAt.toISOString(),
    recipeId: entry.recipeId,
    recipe,
    foodId: entry.foodId,
    food,
    title: entry.title,
    servings: entry.servings,
    quantity: entry.quantity,
    unit: entry.unit,
    photo,
    note: entry.note,
    nutrition: entry.nutritionSnapshot,
    createdAt: entry.createdAt.toISOString(),
    updatedAt: entry.updatedAt.toISOString(),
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
