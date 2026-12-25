import {
  BadRequestException,
  HttpException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { rethrowFile } from '../../files/file-asset-http.js';
import { FileAssetInputError } from '../../files/file-asset-http.js';
import {
  FileAssetNotFoundError,
  FileAssetStateError,
} from '../../files/file-asset.repository.js';
import { UnsafeStorageKeyError } from '../../files/file-storage.js';
import { FileAssetRejectedError } from '../../files/image-bytes.js';
import { rethrowAuthorizationChange } from '../../authorization/change-http.js';
import { SensitivityChangeError } from '../../sensitivity/sensitivity-rule.js';
import { rethrowPlatform } from '../../platform/platform-http.js';
import {
  RecipeInputError,
  RecipeNotFoundError,
  RecipePhotoCleanupError,
  RecipePhotoMissingError,
  RecipePhotoNotFoundError,
} from './recipe.error.js';

export function rethrowRecipe(error: unknown): never {
  if (error instanceof HttpException) {
    throw error;
  }
  if (
    error instanceof RecipeInputError ||
    error instanceof SensitivityChangeError
  ) {
    throw new BadRequestException(error.message);
  }
  if (
    error instanceof RecipeNotFoundError ||
    error instanceof RecipePhotoNotFoundError
  ) {
    throw new NotFoundException(error.message);
  }
  if (
    error instanceof RecipePhotoMissingError ||
    error instanceof RecipePhotoCleanupError
  ) {
    throw new InternalServerErrorException(error.message);
  }
  if (isFileError(error)) {
    rethrowFile(error);
  }
  rethrowAuthorizationChange(error);
  rethrowPlatform(error);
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
