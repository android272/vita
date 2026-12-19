import { isUnitSystem, type UnitSystem } from '@vita/units';
import {
  InvalidAccountBodyError,
  readOptionalPassword,
  readOptionalText,
  readRequiredText,
  requireObject,
} from '../users/account-body.js';

const LOCALE_MAX_LENGTH = 128;

export interface SetupBody {
  email?: string | null;
  username?: string | null;
  displayName: string;
  householdName: string;
  password?: string;
  /** Browser locale or region. Used for dimensions that are not set explicitly. */
  locale?: string | null;
  /** Preset for volume, weight, and length. A named dimension replaces it. */
  unitSystem?: UnitSystem;
  volumeUnitSystem?: UnitSystem;
  weightUnitSystem?: UnitSystem;
  lengthUnitSystem?: UnitSystem;
}

/**
 * First-run body. Role is not accepted: the account is always the instance
 * admin, and the household membership is always household admin.
 * Unknown fields, including `role`, are ignored.
 * `locale` is a browser locale or a region code. `unitSystem`, when present,
 * is the preset for volume, weight, and length and wins over that guess.
 * `volumeUnitSystem`, `weightUnitSystem`, `lengthUnitSystem`, and
 * `unitDefaults` set one dimension and win over the preset.
 */
export function parseSetupBody(body: unknown): SetupBody {
  const record = requireObject(body, 'Setup body');
  const displayName = readRequiredText(record, 'displayName', 'Display name');
  const householdName = readRequiredText(
    record,
    'householdName',
    'Household name',
  );
  return {
    email: readOptionalText(record, 'email', 'Email'),
    username: readOptionalText(record, 'username', 'Username'),
    displayName,
    householdName,
    password: readOptionalPassword(record),
    locale: readOptionalLocale(record),
    unitSystem: readOptionalUnitSystem(record, 'unitSystem'),
    volumeUnitSystem: readDimensionSystem(record, 'volumeUnitSystem', 'volume'),
    weightUnitSystem: readDimensionSystem(record, 'weightUnitSystem', 'weight'),
    lengthUnitSystem: readDimensionSystem(record, 'lengthUnitSystem', 'length'),
  };
}

function readOptionalLocale(
  record: Record<string, unknown>,
): string | null | undefined {
  if (!('locale' in record) || record.locale === undefined) {
    return undefined;
  }
  const value = record.locale;
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new InvalidAccountBodyError('Locale must be a string.');
  }
  if (value.length > LOCALE_MAX_LENGTH) {
    throw new InvalidAccountBodyError(
      `Locale must be ${LOCALE_MAX_LENGTH} characters or fewer.`,
    );
  }
  return value;
}

function readOptionalUnitSystem(
  record: Record<string, unknown>,
  field: string,
): UnitSystem | undefined {
  if (!(field in record) || record[field] === undefined) {
    return undefined;
  }
  return requireUnitSystem(record[field]);
}

function readDimensionSystem(
  record: Record<string, unknown>,
  field: 'volumeUnitSystem' | 'weightUnitSystem' | 'lengthUnitSystem',
  dimension: 'volume' | 'weight' | 'length',
): UnitSystem | undefined {
  const direct = readOptionalUnitSystem(record, field);
  const nested = readUnitDefault(record, dimension);
  if (direct !== undefined && nested !== undefined && direct !== nested) {
    throw new InvalidAccountBodyError(
      `${field} and unitDefaults.${dimension} must be the same unit system.`,
    );
  }
  return direct ?? nested;
}

function readUnitDefault(
  record: Record<string, unknown>,
  dimension: 'volume' | 'weight' | 'length',
): UnitSystem | undefined {
  if (!('unitDefaults' in record) || record.unitDefaults === undefined) {
    return undefined;
  }
  const value = record.unitDefaults;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new InvalidAccountBodyError(
      'unitDefaults must be an object with volume, weight, or length.',
    );
  }
  const defaults = value as Record<string, unknown>;
  for (const key of Object.keys(defaults)) {
    if (key !== 'volume' && key !== 'weight' && key !== 'length') {
      throw new InvalidAccountBodyError(
        'unitDefaults must be an object with volume, weight, or length.',
      );
    }
  }
  if (!(dimension in defaults) || defaults[dimension] === undefined) {
    return undefined;
  }
  return requireUnitSystem(defaults[dimension]);
}

function requireUnitSystem(value: unknown): UnitSystem {
  if (typeof value === 'string' && isUnitSystem(value)) {
    return value;
  }
  throw new InvalidAccountBodyError('Unit system must be IMPERIAL or METRIC.');
}
