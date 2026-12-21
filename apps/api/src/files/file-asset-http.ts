import {
  BadRequestException,
  ConflictException,
  HttpException,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { authorizationHttpException } from '../authorization/authorization-decision.js';
import { AuthorizationDeniedError } from '../authorization/authorization-decision.js';
import {
  readClientHouseholdId,
  type ClientHouseholdClaim,
} from '../authorization/client-household.js';
import { rethrowAsHttp } from '../registry/http-errors.js';
import { FileAssetRejectedError } from './image-bytes.js';
import {
  FileAssetNotFoundError,
  FileAssetStateError,
} from './file-asset.repository.js';
import { UnsafeStorageKeyError } from './file-storage.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class FileAssetInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FileAssetInputError';
  }
}

export interface ParsedUploadRequest {
  personal: boolean;
  claim: ClientHouseholdClaim;
}

export function parseFileAssetId(id: string): string {
  if (!UUID.test(id)) {
    throw new FileAssetInputError('File id must be a UUID.');
  }
  return id.toLowerCase();
}

/** JSON body for `POST /files/uploads`, or the text fields of a multipart upload. */
export function parseUploadRequest(body: unknown): ParsedUploadRequest {
  if (body === undefined || body === null) {
    return { personal: false, claim: { supplied: false } };
  }
  const record = requireObject(body);
  const unexpected = Object.keys(record)
    .filter((key) => key !== 'personal' && key !== 'householdId')
    .sort();
  const extra = unexpected[0];
  if (extra !== undefined) {
    throw new FileAssetInputError(`Unexpected field ${extra}.`);
  }
  return {
    personal: parsePersonalFlag(singleField(record.personal, 'personal')),
    claim: readClientHouseholdId(record),
  };
}

export function claimFromHouseholdQuery(value: unknown): ClientHouseholdClaim {
  if (value === undefined) {
    return { supplied: false };
  }
  const householdId = Array.isArray(value) ? value[0] : value;
  return readClientHouseholdId({ householdId });
}

export function declaredMime(value: string | undefined): string | null {
  if (value === undefined) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

export function rethrowFile(error: unknown): never {
  if (error instanceof HttpException) {
    throw error;
  }
  if (error instanceof AuthorizationDeniedError) {
    throw authorizationHttpException({
      allowed: false,
      reason: error.reason,
      message: error.message,
      moduleId: error.moduleId,
      permission: error.permission,
    });
  }
  if (error instanceof FileAssetNotFoundError) {
    throw new NotFoundException(error.message);
  }
  if (error instanceof FileAssetStateError) {
    throw new ConflictException(error.message);
  }
  if (error instanceof FileAssetRejectedError && error.code === 'too-large') {
    throw new PayloadTooLargeException(error.message);
  }
  if (
    error instanceof FileAssetInputError ||
    error instanceof FileAssetRejectedError ||
    error instanceof UnsafeStorageKeyError
  ) {
    throw new BadRequestException(error.message);
  }
  rethrowAsHttp(error);
}

function parsePersonalFlag(value: unknown): boolean {
  if (value === undefined || value === null || value === '') {
    return false;
  }
  if (value === true || value === 'true') {
    return true;
  }
  if (value === false || value === 'false') {
    return false;
  }
  throw new FileAssetInputError('personal must be true or false.');
}

function singleField(value: unknown, name: string): unknown {
  if (!Array.isArray(value)) {
    return value;
  }
  if (value.length === 1) {
    return value[0];
  }
  throw new FileAssetInputError(`${name} must be a single value.`);
}

function requireObject(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new FileAssetInputError('Upload request must be an object.');
  }
  return body as Record<string, unknown>;
}
