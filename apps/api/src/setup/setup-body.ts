import {
  readOptionalPassword,
  readOptionalText,
  readRequiredText,
  requireObject,
} from '../users/account-body.js';

export interface SetupBody {
  email?: string | null;
  username?: string | null;
  displayName: string;
  householdName: string;
  password?: string;
}

/**
 * First-run body. Role is not accepted: the account is always the instance
 * admin, and the household membership is always household admin.
 * Unknown fields, including `role`, are ignored.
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
  };
}
