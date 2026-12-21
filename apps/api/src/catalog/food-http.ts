import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { FoodReadOnlyError } from './food-source.js';
import { InvalidFoodBodyError } from './food-body.js';
import {
  FoodNotFoundError,
  FoodSourceIdConflictError,
  NutrientDefinitionConflictError,
  UnknownNutrientError,
} from './food.repository.js';

export function rethrowFood(error: unknown): never {
  if (error instanceof HttpException) {
    throw error;
  }
  if (error instanceof FoodNotFoundError) {
    throw new NotFoundException(error.message);
  }
  if (error instanceof FoodReadOnlyError) {
    throw new ForbiddenException(error.message);
  }
  if (
    error instanceof InvalidFoodBodyError ||
    error instanceof UnknownNutrientError
  ) {
    throw new BadRequestException(error.message);
  }
  if (
    error instanceof NutrientDefinitionConflictError ||
    error instanceof FoodSourceIdConflictError
  ) {
    throw new ConflictException(error.message);
  }
  if (error instanceof Error) {
    throw error;
  }
  throw new Error('Food request failed.');
}
