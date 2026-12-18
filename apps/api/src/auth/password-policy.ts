import { randomInt } from 'node:crypto';
import { hasControlCharacter } from '../repository/plain-text.js';
import { PASSWORD_MAX_LENGTH } from './password-hasher.js';

/**
 * Minimum length for a password an admin sets or that setup accepts.
 * Login still accepts whatever hash is already stored. New passwords
 * have to meet this policy. There is no default password.
 */
export const PASSWORD_MIN_LENGTH = 12;

/** Length of a password Vita generates. It is returned once and not stored. */
export const GENERATED_PASSWORD_LENGTH = 24;

const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%^&*-_=+?';
const ALPHABET = `${LOWER}${UPPER}${DIGITS}${SYMBOLS}`;

/**
 * Passwords that must never be assigned, including the obvious defaults.
 * Comparison is lowercase with spaces removed, so "Pass Word" matches "password".
 * A listed word plus up to six trailing digits is the same password.
 */
const GUESSABLE_PASSWORDS = [
  'password',
  'password1',
  'password12',
  'password123',
  'password1234',
  'passw0rd',
  'admin',
  'admin123',
  'administrator',
  'changeme',
  'changeme123',
  'letmein',
  'welcome',
  'welcome1',
  'qwerty',
  'qwerty123',
  '123456',
  '12345678',
  '123456789',
  '1234567890',
  '111111111111',
  'vita',
  'vita123',
  'vitaadmin',
  'household',
  'default',
  'defaultpassword',
  'secret',
  'secret123',
] as const;

const GUESSABLE = new Set<string>(GUESSABLE_PASSWORDS);

export class WeakPasswordError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = 'WeakPasswordError';
  }
}

export interface PasswordIdentity {
  email?: string | null;
  username?: string | null;
  displayName?: string | null;
}

export type ResolvedPassword =
  | { source: 'provided'; password: string }
  | { source: 'generated'; password: string };

/**
 * Uses the caller’s password when they sent one, after the policy check.
 * When they omitted it, generates a password and returns it to the caller
 * once. Neither path substitutes a fixed or guessable password.
 */
export function resolveNewPassword(
  password: string | undefined,
  identity: PasswordIdentity,
): ResolvedPassword {
  if (password === undefined) {
    const generated = generateAcceptablePassword(identity);
    return { source: 'generated', password: generated };
  }
  assertPasswordPolicy(password, identity);
  return { source: 'provided', password };
}

export function assertPasswordPolicy(
  password: string,
  identity: PasswordIdentity,
): void {
  if (password.length < PASSWORD_MIN_LENGTH) {
    throw new WeakPasswordError(
      `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`,
    );
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    throw new WeakPasswordError(
      `Password must be ${PASSWORD_MAX_LENGTH} characters or fewer.`,
    );
  }
  if (hasControlCharacter(password)) {
    throw new WeakPasswordError('Password cannot contain control characters.');
  }
  const normalized = normalizeForComparison(password);
  if (isGuessable(normalized)) {
    throw new WeakPasswordError('Password is too easy to guess.');
  }
  if (matchesIdentity(normalized, identity)) {
    throw new WeakPasswordError(
      'Password must not match the email, username, or display name.',
    );
  }
}

/**
 * Cryptographic password. At least one lowercase letter, uppercase letter,
 * digit, and symbol, then shuffled. Characters that are easy to misread
 * (0, O, 1, l, I) are left out.
 */
export function generateStrongPassword(): string {
  const chars = [pick(LOWER), pick(UPPER), pick(DIGITS), pick(SYMBOLS)];
  while (chars.length < GENERATED_PASSWORD_LENGTH) {
    chars.push(pick(ALPHABET));
  }
  for (let index = chars.length - 1; index > 0; index -= 1) {
    const swap = randomInt(index + 1);
    const current = chars[index];
    const other = chars[swap];
    if (current === undefined || other === undefined) {
      throw new Error('Password generation index is out of range.');
    }
    chars[index] = other;
    chars[swap] = current;
  }
  return chars.join('');
}

function generateAcceptablePassword(identity: PasswordIdentity): string {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const password = generateStrongPassword();
    try {
      assertPasswordPolicy(password, identity);
      return password;
    } catch (error: unknown) {
      if (error instanceof WeakPasswordError) {
        continue;
      }
      throw error;
    }
  }
  throw new WeakPasswordError('Could not generate a password.');
}

function normalizeForComparison(value: string): string {
  return value.toLowerCase().replace(/\s+/gu, '');
}

function isGuessable(normalized: string): boolean {
  if (normalized === '') {
    return true;
  }
  if (/^\d+$/u.test(normalized)) {
    return true;
  }
  if (/^(.)\1+$/u.test(normalized)) {
    return true;
  }
  if (GUESSABLE.has(normalized)) {
    return true;
  }
  for (const word of GUESSABLE_PASSWORDS) {
    if (word.length < 4 || !normalized.startsWith(word)) {
      continue;
    }
    const rest = normalized.slice(word.length);
    if (/^\d{0,6}$/u.test(rest)) {
      return true;
    }
  }
  return false;
}

function matchesIdentity(
  normalized: string,
  identity: PasswordIdentity,
): boolean {
  const candidates = [
    identity.username,
    identity.displayName,
    identity.email,
    emailLocalPart(identity.email),
  ];
  for (const candidate of candidates) {
    if (candidate === undefined || candidate === null) {
      continue;
    }
    const comparable = normalizeForComparison(candidate);
    if (comparable !== '' && comparable === normalized) {
      return true;
    }
  }
  return false;
}

function emailLocalPart(email: string | null | undefined): string | null {
  if (email === undefined || email === null) {
    return null;
  }
  const at = email.indexOf('@');
  if (at <= 0) {
    return null;
  }
  return email.slice(0, at);
}

function pick(alphabet: string): string {
  const index = randomInt(alphabet.length);
  const character = alphabet[index];
  if (character === undefined) {
    throw new Error('Password alphabet is empty.');
  }
  return character;
}
