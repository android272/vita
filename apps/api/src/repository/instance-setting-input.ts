import { Prisma } from '../generated/prisma/client.js';

export const SETTING_KEY_MAX_LENGTH = 128;

export type InstanceSettingField = 'key' | 'value';

export class InvalidInstanceSettingError extends Error {
  readonly field: InstanceSettingField;

  constructor(field: InstanceSettingField, detail: string) {
    super(detail);
    this.name = 'InvalidInstanceSettingError';
    this.field = field;
  }
}

/**
 * Trims a setting key. Keys stay case-sensitive so `unitSystem` is stored
 * exactly that way. Internal whitespace is rejected.
 */
export function requireSettingKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed === '') {
    throw new InvalidInstanceSettingError('key', 'Setting key is empty.');
  }
  if (trimmed.length > SETTING_KEY_MAX_LENGTH) {
    throw new InvalidInstanceSettingError(
      'key',
      `Setting key must be ${SETTING_KEY_MAX_LENGTH} characters or fewer.`,
    );
  }
  if (/\s/u.test(trimmed)) {
    throw new InvalidInstanceSettingError(
      'key',
      'Setting key cannot contain whitespace.',
    );
  }
  return trimmed;
}

export function requireSettingValue(
  value: Prisma.InputJsonValue | null | undefined,
): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  if (value === undefined) {
    throw new InvalidInstanceSettingError(
      'value',
      'Setting value is required.',
    );
  }
  if (value === null) {
    return Prisma.JsonNull;
  }
  return value;
}
