import {
  BadRequestException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { rethrowPlatform } from '../../platform/platform-http.js';
import { RecipeInputError, RecipeNotFoundError } from './recipe.error.js';

export function rethrowRecipe(error: unknown): never {
  if (error instanceof HttpException) {
    throw error;
  }
  if (error instanceof RecipeInputError) {
    throw new BadRequestException(error.message);
  }
  if (error instanceof RecipeNotFoundError) {
    throw new NotFoundException(error.message);
  }
  rethrowPlatform(error);
}
