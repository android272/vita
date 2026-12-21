import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  AuthorizationDeniedError,
  authorizationHttpException,
  type AuthorizationDenial,
} from '../authorization/authorization-decision.js';
import { rethrowAsHttp } from '../registry/http-errors.js';
import { WorkspaceAccessError } from '../workspace/workspace-access.js';
import { FieldValueError } from './field-schema.js';

/** A caller asked for a command, widget, or module that is not registered. */
export class PlatformNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlatformNotFoundError';
  }
}

/** The request body or query is not valid. The handler does not run. */
export class PlatformInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlatformInputError';
  }
}

/** The registry did not finish startup. Do not serve a partial catalog. */
export class PlatformStartupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlatformStartupError';
  }
}

const CONNECTION_URL = /(postgres(?:ql)?|redis):\/\/\S+/gi;

export function redactSecrets(value: string): string {
  return value.replace(CONNECTION_URL, (_match, scheme: string) => {
    return `${scheme.toLowerCase()}://***`;
  });
}

export function rethrowPlatform(error: unknown): never {
  if (error instanceof AuthorizationDeniedError) {
    throw authorizationHttpException(denialFrom(error));
  }
  if (error instanceof PlatformNotFoundError) {
    throw new NotFoundException(error.message);
  }
  if (error instanceof WorkspaceAccessError) {
    throw new ForbiddenException(error.message);
  }
  if (error instanceof PlatformInputError || error instanceof FieldValueError) {
    throw new BadRequestException(error.message);
  }
  if (error instanceof PlatformStartupError) {
    throw new ServiceUnavailableException(error.message);
  }
  rethrowAsHttp(error);
}

function denialFrom(error: AuthorizationDeniedError): AuthorizationDenial {
  return {
    allowed: false,
    reason: error.reason,
    message: error.message,
    moduleId: error.moduleId,
    permission: error.permission,
  };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function unknownKeys(
  value: Record<string, unknown>,
  allowed: readonly string[],
): string[] {
  const names = new Set(allowed);
  return Object.keys(value)
    .filter((key) => !names.has(key))
    .sort();
}
