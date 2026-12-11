import {
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  InstanceModuleNotFoundError,
  InvalidModuleIdError,
  InvalidModuleUpdateError,
  ModuleDisabledError,
  ModuleNotRegisteredError,
  ModuleRegistryUnavailableError,
} from './module-errors.js';

export function rethrowAsHttp(error: unknown): never {
  if (
    error instanceof ModuleNotRegisteredError ||
    error instanceof ModuleDisabledError
  ) {
    throw new NotFoundException(error.message);
  }
  if (
    error instanceof InvalidModuleIdError ||
    error instanceof InvalidModuleUpdateError
  ) {
    throw new BadRequestException(error.message);
  }
  if (
    error instanceof ModuleRegistryUnavailableError ||
    error instanceof InstanceModuleNotFoundError
  ) {
    throw new ServiceUnavailableException(error.message);
  }
  throw error;
}
