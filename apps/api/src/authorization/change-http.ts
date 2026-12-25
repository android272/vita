import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { AuthorizationChangeError } from './authorization-errors.js';

export function rethrowAuthorizationChange(error: unknown): void {
  if (!(error instanceof AuthorizationChangeError)) {
    return;
  }
  if (error.status === 404) {
    throw new NotFoundException(error.message);
  }
  if (error.status === 400) {
    throw new BadRequestException(error.message);
  }
  throw new ForbiddenException(error.message);
}
