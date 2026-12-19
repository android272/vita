import {
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';
import { InvalidUnitSystemError } from '@vita/units';
import { rethrowAsHttp } from '../registry/http-errors.js';
import { InvalidUnitSystemBodyError } from './parse-unit-system.js';
import { InvalidStoredUnitSystemError } from './unit-system.service.js';

export function rethrowUnitSystem(error: unknown): never {
  if (error instanceof InvalidUnitSystemBodyError) {
    throw new BadRequestException(error.message);
  }
  if (
    error instanceof InvalidStoredUnitSystemError ||
    error instanceof InvalidUnitSystemError
  ) {
    throw new InternalServerErrorException(error.message);
  }
  rethrowAsHttp(error);
}
