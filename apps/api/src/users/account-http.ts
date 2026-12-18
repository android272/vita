import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { WeakPasswordError } from '../auth/password-policy.js';
import { InvalidHouseholdRoleError } from '../repository/household-member-input.js';
import { InvalidHouseholdNameError } from '../repository/household-name.js';
import { InvalidUserInputError } from '../repository/user-input.js';
import {
  UserAlreadyExistsError,
  UserNotFoundError,
} from '../repository/user.repository.js';
import {
  DefaultHouseholdMissingError,
  SetupAlreadyCompleteError,
} from '../setup/setup-errors.js';
import { InvalidAccountBodyError } from './account-body.js';
import { LastActiveAdminError } from './last-admin.js';

/** Maps account and setup failures to HTTP. Unknown errors are rethrown. */
export function accountHttpException(error: unknown): Error {
  if (
    error instanceof InvalidAccountBodyError ||
    error instanceof InvalidUserInputError ||
    error instanceof InvalidHouseholdNameError ||
    error instanceof InvalidHouseholdRoleError ||
    error instanceof WeakPasswordError
  ) {
    return new BadRequestException(error.message);
  }
  if (
    error instanceof UserAlreadyExistsError ||
    error instanceof SetupAlreadyCompleteError ||
    error instanceof LastActiveAdminError ||
    error instanceof DefaultHouseholdMissingError
  ) {
    return new ConflictException(error.message);
  }
  if (error instanceof UserNotFoundError) {
    return new NotFoundException(error.message);
  }
  if (error instanceof Error) {
    return error;
  }
  return new Error('Account request failed.');
}
