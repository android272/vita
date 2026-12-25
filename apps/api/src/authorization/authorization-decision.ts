import {
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
  type HttpException,
} from '@nestjs/common';
import type { AuthorizationRequest } from '@vita/contracts';

export const AUTHORIZATION_DENIAL_REASONS = [
  'unauthenticated',
  'household-mismatch',
  'module-not-registered',
  'module-disabled',
  'not-household-member',
  'shopping-item-hidden',
  'file-asset-hidden',
  'record-hidden',
  'permission-not-declared',
] as const;

export type AuthorizationDenialReason =
  (typeof AUTHORIZATION_DENIAL_REASONS)[number];

/** Allowed check. `request` uses the server session, never a client household id. */
export interface AuthorizationAllowance {
  allowed: true;
  request: AuthorizationRequest;
}

export interface AuthorizationDenial {
  allowed: false;
  reason: AuthorizationDenialReason;
  message: string;
  moduleId: string;
  permission: string;
}

export type AuthorizationDecision =
  AuthorizationAllowance | AuthorizationDenial;

export function denyAuthorization(input: {
  reason: AuthorizationDenialReason;
  message: string;
  moduleId: string;
  permission: string;
}): AuthorizationDenial {
  return {
    allowed: false,
    reason: input.reason,
    message: input.message,
    moduleId: input.moduleId,
    permission: input.permission,
  };
}

/** Thrown by `assertAuthorized`. HTTP handlers map this to 401, 403, or 404. */
export class AuthorizationDeniedError extends Error {
  readonly reason: AuthorizationDenialReason;
  readonly moduleId: string;
  readonly permission: string;

  constructor(denial: AuthorizationDenial) {
    super(denial.message);
    this.name = 'AuthorizationDeniedError';
    this.reason = denial.reason;
    this.moduleId = denial.moduleId;
    this.permission = denial.permission;
  }
}

/**
 * Status codes already used by the API.
 * A missing session stays 401. A disabled or unknown module stays 404.
 * A shopping item the caller cannot see stays 404, the same as a missing row.
 * A file the caller cannot see stays 404, the same as a missing file.
 * A personal or private record the caller cannot see stays 404.
 * Membership, household mismatch, and an undeclared permission are 403.
 */
export function authorizationHttpException(
  denial: AuthorizationDenial,
): HttpException {
  switch (denial.reason) {
    case 'unauthenticated':
      return new UnauthorizedException('Authentication is required.');
    case 'module-disabled':
    case 'module-not-registered':
    case 'shopping-item-hidden':
    case 'file-asset-hidden':
    case 'record-hidden':
      return new NotFoundException(denial.message);
    case 'household-mismatch':
    case 'not-household-member':
    case 'permission-not-declared':
      return new ForbiddenException(denial.message);
    default: {
      const unexpected: never = denial.reason;
      throw new Error(`Unknown authorization denial: ${String(unexpected)}`);
    }
  }
}
