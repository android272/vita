import {
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { AuditPayloadError } from './audit-payload.js';

export function rethrowAudit(error: unknown): never {
  if (error instanceof AuditPayloadError) {
    throw new BadRequestException(error.message);
  }
  if (error instanceof AuditNotFoundError) {
    throw new NotFoundException(error.message);
  }
  if (error instanceof AuditAuthError) {
    throw new UnauthorizedException(error.message);
  }
  throw error;
}

export class AuditNotFoundError extends Error {
  constructor() {
    super('Audit entry was not found.');
    this.name = 'AuditNotFoundError';
  }
}

export class AuditAuthError extends Error {
  constructor() {
    super('Authentication is required.');
    this.name = 'AuditAuthError';
  }
}

export function parseAuditEventId(id: string): string {
  const trimmed = id.trim();
  if (trimmed === '') {
    throw new BadRequestException('Audit entry id is required.');
  }
  return trimmed;
}
