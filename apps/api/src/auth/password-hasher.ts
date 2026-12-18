import { Injectable, Logger } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { randomBytes } from 'node:crypto';

/** OWASP Argon2id baseline: 19 MiB, 2 passes, 1 lane. */
export const ARGON2ID_MEMORY_KIB = 19_456;
export const ARGON2ID_TIME_COST = 2;
export const ARGON2ID_PARALLELISM = 1;
export const PASSWORD_MAX_LENGTH = 1024;

// Argon2id is the library default. The hash prefix test locks that choice.
// The Algorithm enum is a const enum, which this project cannot import.
const ARGON2ID_OPTIONS = {
  memoryCost: ARGON2ID_MEMORY_KIB,
  timeCost: ARGON2ID_TIME_COST,
  parallelism: ARGON2ID_PARALLELISM,
} as const;

/**
 * Argon2id password hashing.
 * Login verifies the stored hash. A missing account is checked against a
 * dummy hash so the failure takes similar time.
 */
@Injectable()
export class PasswordHasher {
  private readonly logger = new Logger(PasswordHasher.name);
  private dummy: Promise<string> | undefined;

  async hash(password: string): Promise<string> {
    if (password === '') {
      throw new Error('Password is empty.');
    }
    if (password.length > PASSWORD_MAX_LENGTH) {
      throw new Error('Password is too long.');
    }
    return hash(password, ARGON2ID_OPTIONS);
  }

  /**
   * Returns false when the password does not match or the stored value is
   * not an Argon2 hash. The password and the hash are not logged.
   */
  async verify(storedHash: string, password: string): Promise<boolean> {
    if (password.length > PASSWORD_MAX_LENGTH) {
      return false;
    }
    try {
      return await verify(storedHash, password);
    } catch {
      this.logger.error(
        'Stored password hash could not be verified because it is not a valid Argon2 hash.',
      );
      return false;
    }
  }

  /** Stable hash used when no account matches the identifier. */
  dummyHash(): Promise<string> {
    this.dummy ??= hash(randomBytes(32).toString('hex'), ARGON2ID_OPTIONS);
    return this.dummy;
  }
}
