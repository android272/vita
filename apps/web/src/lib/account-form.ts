import {
  isUserRole,
  type CreateUserInput,
  type LoginInput,
  type ResetPasswordInput,
  type SetupInput,
  type UpdateUserInput,
  type UserRole,
} from '@vita/core';

export const DISPLAY_NAME_MAX_LENGTH = 80;
export const EMAIL_MAX_LENGTH = 254;
export const USERNAME_MAX_LENGTH = 64;
export const HOUSEHOLD_NAME_MAX_LENGTH = 120;
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 1024;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const USERNAME_PATTERN = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/u;

export type PasswordChoice = 'generate' | 'choose';

export interface AccountFieldErrors {
  displayName?: string;
  email?: string;
  username?: string;
  householdName?: string;
  password?: string;
  confirmPassword?: string;
  identity?: string;
  role?: string;
}

export interface SetupFormValues {
  displayName: string;
  email: string;
  username: string;
  householdName: string;
  passwordChoice: PasswordChoice;
  password: string;
  confirmPassword: string;
}

export interface CreateUserFormValues {
  displayName: string;
  email: string;
  username: string;
  role: string;
  passwordChoice: PasswordChoice;
  password: string;
  confirmPassword: string;
}

export interface UpdateUserFormValues {
  displayName: string;
  role: string;
}

export interface ResetPasswordFormValues {
  passwordChoice: PasswordChoice;
  password: string;
  confirmPassword: string;
}

export interface LoginFormValues {
  identifier: string;
  password: string;
}

export interface LoginFieldErrors {
  identifier?: string;
  password?: string;
}

export type SetupFormResult =
  { ok: true; value: SetupInput } | { ok: false; errors: AccountFieldErrors };

export type CreateUserFormResult =
  | { ok: true; value: CreateUserInput }
  | { ok: false; errors: AccountFieldErrors };

export type UpdateUserFormResult =
  | { ok: true; value: UpdateUserInput }
  | { ok: false; errors: AccountFieldErrors };

export type ResetPasswordFormResult =
  | { ok: true; value: ResetPasswordInput }
  | { ok: false; errors: AccountFieldErrors };

export type LoginFormResult =
  { ok: true; value: LoginInput } | { ok: false; errors: LoginFieldErrors };

export function validateSetupForm(values: SetupFormValues): SetupFormResult {
  const errors: AccountFieldErrors = {};
  const displayName = readDisplayName(values.displayName, errors);
  const householdName = readHouseholdName(values.householdName, errors);
  const email = readEmail(values.email, errors);
  const username = readUsername(values.username, errors);
  requireIdentity(email, username, errors);
  const password = readChosenPassword(
    values.passwordChoice,
    values.password,
    values.confirmPassword,
    { email, username, displayName: displayName ?? '' },
    errors,
  );
  if (
    !valid(errors) ||
    displayName === undefined ||
    householdName === undefined
  ) {
    return { ok: false, errors };
  }
  const value: SetupInput = { displayName, householdName };
  if (email !== undefined) {
    value.email = email;
  }
  if (username !== undefined) {
    value.username = username;
  }
  if (password !== undefined) {
    value.password = password;
  }
  return { ok: true, value };
}

export function validateCreateUserForm(
  values: CreateUserFormValues,
): CreateUserFormResult {
  const errors: AccountFieldErrors = {};
  const displayName = readDisplayName(values.displayName, errors);
  const email = readEmail(values.email, errors);
  const username = readUsername(values.username, errors);
  requireIdentity(email, username, errors);
  const role = readRole(values.role, errors);
  const password = readChosenPassword(
    values.passwordChoice,
    values.password,
    values.confirmPassword,
    { email, username, displayName: displayName ?? '' },
    errors,
  );
  if (!valid(errors) || displayName === undefined || role === undefined) {
    return { ok: false, errors };
  }
  const value: CreateUserInput = { displayName, role };
  if (email !== undefined) {
    value.email = email;
  }
  if (username !== undefined) {
    value.username = username;
  }
  if (password !== undefined) {
    value.password = password;
  }
  return { ok: true, value };
}

export function validateUpdateUserForm(
  values: UpdateUserFormValues,
): UpdateUserFormResult {
  const errors: AccountFieldErrors = {};
  const displayName = readDisplayName(values.displayName, errors);
  const role = readRole(values.role, errors);
  if (!valid(errors) || displayName === undefined || role === undefined) {
    return { ok: false, errors };
  }
  return { ok: true, value: { displayName, role } };
}

export function validateResetPasswordForm(
  values: ResetPasswordFormValues,
): ResetPasswordFormResult {
  const errors: AccountFieldErrors = {};
  const password = readChosenPassword(
    values.passwordChoice,
    values.password,
    values.confirmPassword,
    { displayName: '' },
    errors,
  );
  if (!valid(errors)) {
    return { ok: false, errors };
  }
  if (password === undefined) {
    return { ok: true, value: {} };
  }
  return { ok: true, value: { password } };
}

export function validateLoginForm(values: LoginFormValues): LoginFormResult {
  const errors: LoginFieldErrors = {};
  const identifier = values.identifier.trim();
  if (identifier === '') {
    errors.identifier = 'Enter the email or username for this account.';
  }
  if (values.password === '') {
    errors.password = 'Enter the password.';
  }
  if (errors.identifier !== undefined || errors.password !== undefined) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    value: { identifier, password: values.password },
  };
}

export function roleLabel(role: UserRole): string {
  return role === 'ADMIN' ? 'Admin' : 'Member';
}

function readDisplayName(
  raw: string,
  errors: AccountFieldErrors,
): string | undefined {
  const trimmed = raw.trim();
  if (trimmed === '') {
    errors.displayName = 'Display name is required.';
    return undefined;
  }
  if (trimmed.length > DISPLAY_NAME_MAX_LENGTH) {
    errors.displayName = `Display name must be ${DISPLAY_NAME_MAX_LENGTH} characters or fewer.`;
    return undefined;
  }
  if (hasControlCharacter(trimmed)) {
    errors.displayName = 'Display name cannot contain control characters.';
    return undefined;
  }
  return trimmed;
}

function readHouseholdName(
  raw: string,
  errors: AccountFieldErrors,
): string | undefined {
  const trimmed = raw.trim();
  if (trimmed === '') {
    errors.householdName = 'Household name is required.';
    return undefined;
  }
  if (trimmed.length > HOUSEHOLD_NAME_MAX_LENGTH) {
    errors.householdName = `Household name must be ${HOUSEHOLD_NAME_MAX_LENGTH} characters or fewer.`;
    return undefined;
  }
  if (hasControlCharacter(trimmed)) {
    errors.householdName = 'Household name cannot contain control characters.';
    return undefined;
  }
  return trimmed;
}

function readEmail(
  raw: string,
  errors: AccountFieldErrors,
): string | undefined {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === '') {
    return undefined;
  }
  if (trimmed.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(trimmed)) {
    errors.email = 'Email must look like name@example.com.';
    return undefined;
  }
  return trimmed;
}

function readUsername(
  raw: string,
  errors: AccountFieldErrors,
): string | undefined {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === '') {
    return undefined;
  }
  if (trimmed.length > USERNAME_MAX_LENGTH) {
    errors.username = `Username must be ${USERNAME_MAX_LENGTH} characters or fewer.`;
    return undefined;
  }
  if (!USERNAME_PATTERN.test(trimmed)) {
    errors.username =
      'Username must use letters, digits, and . _ - and start and end with a letter or digit.';
    return undefined;
  }
  return trimmed;
}

function requireIdentity(
  email: string | undefined,
  username: string | undefined,
  errors: AccountFieldErrors,
): void {
  if (
    email === undefined &&
    username === undefined &&
    errors.email === undefined &&
    errors.username === undefined
  ) {
    errors.identity = 'Enter an email or a username.';
  }
}

function readRole(
  raw: string,
  errors: AccountFieldErrors,
): UserRole | undefined {
  if (!isUserRole(raw)) {
    errors.role = 'Choose Admin or Member.';
    return undefined;
  }
  return raw;
}

interface PasswordIdentity {
  email?: string;
  username?: string;
  displayName: string;
}

function readChosenPassword(
  choice: PasswordChoice,
  password: string,
  confirmPassword: string,
  identity: PasswordIdentity,
  errors: AccountFieldErrors,
): string | undefined {
  if (choice === 'generate') {
    return undefined;
  }
  if (password === '') {
    errors.password = 'Enter a password, or generate one instead.';
    return undefined;
  }
  if (password.length < PASSWORD_MIN_LENGTH) {
    errors.password = `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  } else if (password.length > PASSWORD_MAX_LENGTH) {
    errors.password = `Password must be ${PASSWORD_MAX_LENGTH} characters or fewer.`;
  } else if (hasControlCharacter(password)) {
    errors.password = 'Password cannot contain control characters.';
  } else if (matchesIdentity(password, identity)) {
    errors.password =
      'Password must not match the email, username, or display name.';
  }
  if (confirmPassword !== password) {
    errors.confirmPassword = 'Passwords do not match.';
  }
  if (errors.password !== undefined || errors.confirmPassword !== undefined) {
    return undefined;
  }
  return password;
}

function matchesIdentity(
  password: string,
  identity: PasswordIdentity,
): boolean {
  const normalized = password.toLowerCase().replace(/\s+/gu, '');
  const candidates = [
    identity.username,
    identity.displayName,
    identity.email,
    emailLocalPart(identity.email),
  ];
  for (const candidate of candidates) {
    if (candidate === undefined) {
      continue;
    }
    const comparable = candidate.toLowerCase().replace(/\s+/gu, '');
    if (comparable !== '' && comparable === normalized) {
      return true;
    }
  }
  return false;
}

function emailLocalPart(email: string | undefined): string | undefined {
  if (email === undefined) {
    return undefined;
  }
  const at = email.indexOf('@');
  if (at <= 0) {
    return undefined;
  }
  return email.slice(0, at);
}

function valid(errors: AccountFieldErrors): boolean {
  return Object.values(errors).every((entry) => entry === undefined);
}

function hasControlCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0);
    if (code !== undefined && (code <= 31 || code === 127)) {
      return true;
    }
  }
  return false;
}
