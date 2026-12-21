import {
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { SettingScope } from '@vita/contracts';
import { SETTING_SCOPES } from '@vita/contracts';
import {
  AuthorizationDeniedError,
  authorizationHttpException,
  type AuthorizationDenial,
} from '../authorization/authorization-decision.js';
import { readClientHouseholdId } from '../authorization/client-household.js';
import { rethrowAsHttp } from '../registry/http-errors.js';
import { ModuleRegistryUnavailableError } from '../registry/module-errors.js';
import {
  InvalidSettingValueError,
  InvalidStoredSettingError,
  SettingAccessError,
  SettingNotDeclaredError,
  SettingScopeError,
  SettingWriteForbiddenError,
  UnitDefaultSettingError,
} from './setting-errors.js';

const WRITE_FIELDS = new Set(['value', 'scope', 'householdId']);

export interface SettingWriteBody {
  value: unknown;
  scope?: SettingScope;
  clientHouseholdId?: string;
}

export function parseSettingWrite(body: unknown): SettingWriteBody {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new InvalidSettingValueError(
      '',
      'Setting write body must be a JSON object with a value.',
    );
  }
  const record = body as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!WRITE_FIELDS.has(key)) {
      throw new InvalidSettingValueError(
        '',
        `Setting write body cannot include "${key}".`,
      );
    }
  }
  if (!Object.prototype.hasOwnProperty.call(record, 'value')) {
    throw new InvalidSettingValueError(
      '',
      'Setting write body must include a value.',
    );
  }
  const claim = readClientHouseholdId(record);
  return {
    value: record.value,
    ...(record.scope === undefined
      ? {}
      : { scope: parseSettingScope(record.scope) }),
    ...(claim.supplied ? { clientHouseholdId: claim.householdId } : {}),
  };
}

export function parseOptionalScope(value: unknown): SettingScope | undefined {
  if (value === undefined) {
    return undefined;
  }
  return parseSettingScope(value);
}

export function clientHouseholdFromQuery(
  householdId: unknown,
): string | undefined {
  const claim = readClientHouseholdId({ householdId });
  if (!claim.supplied) {
    return undefined;
  }
  return claim.householdId;
}

export function rethrowSetting(error: unknown): never {
  if (error instanceof AuthorizationDeniedError) {
    throw authorizationHttpException(denialFrom(error));
  }
  if (
    error instanceof SettingNotDeclaredError ||
    error instanceof UnitDefaultSettingError
  ) {
    throw new NotFoundException(error.message);
  }
  if (
    error instanceof InvalidSettingValueError ||
    error instanceof SettingScopeError
  ) {
    throw new BadRequestException(error.message);
  }
  if (
    error instanceof SettingWriteForbiddenError ||
    error instanceof SettingAccessError
  ) {
    throw new ForbiddenException(error.message);
  }
  if (error instanceof InvalidStoredSettingError) {
    throw new InternalServerErrorException(error.message);
  }
  if (error instanceof ModuleRegistryUnavailableError) {
    throw new ServiceUnavailableException(error.message);
  }
  rethrowAsHttp(error);
}

function parseSettingScope(value: unknown): SettingScope {
  if (
    typeof value === 'string' &&
    (SETTING_SCOPES as readonly string[]).includes(value)
  ) {
    return value as SettingScope;
  }
  throw new SettingScopeError(
    '',
    'Setting scope must be user, module, household, or instance.',
  );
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
