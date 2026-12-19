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
  /** Browser locale or region. Used only when unitSystem is omitted. */
  locale?: string | null;
  /** Explicit instance default. Wins over locale. */
  unitSystem?: UnitSystem;
}

/**
 * First-run body. Role is not accepted: the account is always the instance
 * admin, and the household membership is always household admin.
 * Unknown fields, including `role`, are ignored.
 * `locale` is a browser locale or a region code. `unitSystem`, when present,
 * is the instance default and wins over that guess.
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
    unitSystem: readOptionalUnitSystem(record),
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
): UnitSystem | undefined {
  if (!('unitSystem' in record) || record.unitSystem === undefined) {
    return undefined;
  }
  const value = record.unitSystem;
  if (typeof value === 'string' && isUnitSystem(value)) {
    return value;
  }
  throw new InvalidAccountBodyError('Unit system must be IMPERIAL or METRIC.');
}
