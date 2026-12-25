import { isUserRole, type UserRole } from '@vita/types';
import { hasControlCharacter } from './plain-text.js';

export const DISPLAY_NAME_MAX_LENGTH = 80;
export const EMAIL_MAX_LENGTH = 254;
export const USERNAME_MAX_LENGTH = 64;
export const PASSWORD_HASH_MAX_LENGTH = 1024;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const USERNAME_PATTERN = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/u;

export type UserInputField =
  | 'identity'
  | 'email'
  | 'username'
  | 'displayName'
  | 'passwordHash'
  | 'role'
  | 'id';

export class InvalidUserInputError extends Error {
  readonly field: UserInputField;

  constructor(field: UserInputField, detail: string) {
    super(detail);
    this.name = 'InvalidUserInputError';
    this.field = field;
  }
}

export interface NewUserInput {
  email?: string | null;
  username?: string | null;
  displayName: string;
  role: UserRole;
  passwordHash: string;
}

export interface NewIdentityInput {
  email?: string | null;
  username?: string | null;
  displayName: string;
  role: UserRole;
}

export interface AccountIdentityInput {
  email?: string | null;
  username?: string | null;
  displayName: string;
}

export interface NormalizedAccountIdentity {
  email: string | null;
  username: string | null;
  displayName: string;
}

export interface NormalizedNewUser {
  email: string | null;
  username: string | null;
  displayName: string;
  role: UserRole;
  passwordHash: string;
}

export interface NormalizedNewIdentity {
  email: string | null;
  username: string | null;
  displayName: string;
  role: UserRole;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Normalizes email, username, and display name.
 * Email and username are trimmed and lowercased. At least one is required.
 * This does not hash a password or choose a role.
 */
export function normalizeAccountIdentity(
  input: AccountIdentityInput,
): NormalizedAccountIdentity {
  const email = normalizeEmail(input.email);
  const username = normalizeUsername(input.username);
  if (email === null && username === null) {
    throw new InvalidUserInputError(
      'identity',
      'A user needs an email or a username.',
    );
  }

  return {
    email,
    username,
    displayName: normalizeDisplayName(input.displayName),
  };
}

/**
 * Normalizes a new member before insert.
 * The password hash is stored as given. This layer does not hash passwords.
 */
export function normalizeNewUser(input: NewUserInput): NormalizedNewUser {
  return {
    ...normalizeAccountIdentity(input),
    role: normalizeInstanceRole(input.role),
    passwordHash: normalizePasswordHash(input.passwordHash),
  };
}

/**
 * Normalizes a non-login identity. Email and username are optional.
 * Display name is required. No password is accepted here.
 */
export function normalizeNewIdentity(
  input: NewIdentityInput,
): NormalizedNewIdentity {
  return {
    email: normalizeEmail(input.email),
    username: normalizeUsername(input.username),
    displayName: normalizeDisplayName(input.displayName),
    role: normalizeInstanceRole(input.role),
  };
}

/** Login activation needs an email or a username, matching password login. */
export function requireLoginIdentity(input: {
  email: string | null;
  username: string | null;
}): void {
  if (input.email === null && input.username === null) {
    throw new InvalidUserInputError(
      'identity',
      'A user needs an email or a username.',
    );
  }
}

/** Lookup key for findByEmail. Blank input is rejected. Format is not. */
export function normalizeEmailLookup(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (normalized === '') {
    throw new InvalidUserInputError('email', 'Email is empty.');
  }
  return normalized;
}

/** Lookup key for findByUsername. Blank input is rejected. */
export function normalizeUsernameLookup(username: string): string {
  const normalized = username.trim().toLowerCase();
  if (normalized === '') {
    throw new InvalidUserInputError('username', 'Username is empty.');
  }
  return normalized;
}

/**
 * Login identifier. An `@` selects email. Anything else selects username.
 * Both are trimmed and lowercased, matching how they are stored.
 */
export function normalizeLoginIdentifier(identifier: string): {
  kind: 'email' | 'username';
  value: string;
} {
  const value = identifier.trim().toLowerCase();
  if (value === '') {
    throw new InvalidUserInputError('identity', 'Identifier is empty.');
  }
  if (value.includes('@')) {
    return { kind: 'email', value };
  }
  return { kind: 'username', value };
}

export function requireUserId(id: string): string {
  const trimmed = id.trim();
  if (!UUID_PATTERN.test(trimmed)) {
    throw new InvalidUserInputError('id', 'User id must be a UUID.');
  }
  return trimmed;
}

export function normalizeEmail(
  email: string | null | undefined,
): string | null {
  if (email === undefined || email === null) {
    return null;
  }
  const normalized = email.trim().toLowerCase();
  if (normalized === '') {
    return null;
  }
  if (normalized.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(normalized)) {
    throw new InvalidUserInputError(
      'email',
      'Email must look like name@example.com.',
    );
  }
  return normalized;
}

export function normalizeUsername(
  username: string | null | undefined,
): string | null {
  if (username === undefined || username === null) {
    return null;
  }
  const normalized = username.trim().toLowerCase();
  if (normalized === '') {
    return null;
  }
  if (normalized.length > USERNAME_MAX_LENGTH) {
    throw new InvalidUserInputError(
      'username',
      `Username must be ${USERNAME_MAX_LENGTH} characters or fewer.`,
    );
  }
  if (!USERNAME_PATTERN.test(normalized)) {
    throw new InvalidUserInputError(
      'username',
      'Username must use letters, digits, and . _ - and start and end with a letter or digit.',
    );
  }
  return normalized;
}

export function normalizeDisplayName(displayName: string): string {
  const trimmed = displayName.trim();
  if (trimmed === '') {
    throw new InvalidUserInputError('displayName', 'Display name is empty.');
  }
  if (trimmed.length > DISPLAY_NAME_MAX_LENGTH) {
    throw new InvalidUserInputError(
      'displayName',
      `Display name must be ${DISPLAY_NAME_MAX_LENGTH} characters or fewer.`,
    );
  }
  if (hasControlCharacter(trimmed)) {
    throw new InvalidUserInputError(
      'displayName',
      'Display name cannot contain control characters.',
    );
  }
  return trimmed;
}

export function normalizeInstanceRole(role: UserRole): UserRole {
  if (!isUserRole(role)) {
    throw new InvalidUserInputError(
      'role',
      'Instance role must be ADMIN or MEMBER.',
    );
  }
  return role;
}

export function normalizePasswordHash(passwordHash: string): string {
  if (passwordHash.trim() === '' || passwordHash !== passwordHash.trim()) {
    throw new InvalidUserInputError(
      'passwordHash',
      'Password hash must not be empty or padded with spaces.',
    );
  }
  if (passwordHash.length > PASSWORD_HASH_MAX_LENGTH) {
    throw new InvalidUserInputError(
      'passwordHash',
      `Password hash must be ${PASSWORD_HASH_MAX_LENGTH} characters or fewer.`,
    );
  }
  return passwordHash;
}
