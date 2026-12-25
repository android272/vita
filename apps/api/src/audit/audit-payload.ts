import type { Prisma } from '../generated/prisma/client.js';

const FORBIDDEN_METADATA_KEYS = new Set([
  'password',
  'passwordHash',
  'token',
  'tokenHash',
  'secret',
  'note',
  'notes',
  'body',
  'content',
  'text',
  'title',
  'description',
  'symptom',
  'symptoms',
  'ingredients',
  'nutritionSnapshot',
  'bytes',
  'photo',
]);

const ALLOWED_METADATA_KEYS = new Set([
  'adminAction',
  'visibility',
  'previousVisibility',
  'enabled',
  'accountState',
  'role',
  'viewCount',
  'windowMs',
  'variant',
  'personal',
  'permissionChange',
  'managementChange',
  'profileId',
]);

export class AuditPayloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuditPayloadError';
  }
}

/**
 * Keep audit metadata to a small allow-list. Sensitive record content
 * must not be copied into the event.
 */
export function sanitizeAuditMetadata(
  metadata: Prisma.InputJsonValue | null | undefined,
): Prisma.InputJsonValue | undefined {
  if (metadata === undefined || metadata === null) {
    return undefined;
  }
  if (typeof metadata !== 'object' || Array.isArray(metadata)) {
    throw new AuditPayloadError('Audit metadata must be a JSON object.');
  }
  const record = metadata as Record<string, unknown>;
  const cleaned: { [key: string]: string | number | boolean | null } = {};
  for (const [key, value] of Object.entries(record)) {
    if (FORBIDDEN_METADATA_KEYS.has(key)) {
      throw new AuditPayloadError(
        `Audit metadata must not include sensitive field "${key}".`,
      );
    }
    if (!ALLOWED_METADATA_KEYS.has(key)) {
      throw new AuditPayloadError(
        `Audit metadata key "${key}" is not allowed.`,
      );
    }
    if (
      typeof value !== 'string' &&
      typeof value !== 'number' &&
      typeof value !== 'boolean' &&
      value !== null
    ) {
      throw new AuditPayloadError(
        `Audit metadata field "${key}" must be a string, number, boolean, or null.`,
      );
    }
    cleaned[key] = value;
  }
  return cleaned;
}

export function metadataContainsSensitiveContent(value: unknown): boolean {
  if (value === null || value === undefined) {
    return false;
  }
  const encoded = JSON.stringify(value).toLowerCase();
  return (
    encoded.includes('password') ||
    encoded.includes('token') ||
    encoded.includes('"note"') ||
    encoded.includes('symptom')
  );
}
