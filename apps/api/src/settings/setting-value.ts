import type { JsonValue, SettingValueType } from '@vita/contracts';
import { InvalidSettingValueError } from './setting-errors.js';

function isSettingInput(value: unknown): value is JsonValue {
  if (value === null) {
    return true;
  }
  if (typeof value === 'string' || typeof value === 'boolean') {
    return true;
  }
  return typeof value === 'number' && Number.isFinite(value);
}

export function settingValueMatches(
  value: JsonValue,
  type: SettingValueType,
): boolean {
  if (value === null) {
    return false;
  }
  if (type === 'boolean') {
    return typeof value === 'boolean';
  }
  if (type === 'string') {
    return typeof value === 'string';
  }
  if (type === 'number') {
    return typeof value === 'number' && Number.isFinite(value);
  }
  return typeof value === 'number' && Number.isInteger(value);
}

/** Rejects values that are not the declaration's JSON type. */
export function requireSettingType(
  key: string,
  value: unknown,
  type: SettingValueType,
): JsonValue {
  if (!isSettingInput(value) || !settingValueMatches(value, type)) {
    throw new InvalidSettingValueError(
      key,
      `Setting ${key} must be a ${type}.`,
    );
  }
  return value;
}
