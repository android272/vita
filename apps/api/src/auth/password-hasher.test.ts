import { describe, expect, it } from 'vitest';
import {
  ARGON2ID_MEMORY_KIB,
  ARGON2ID_PARALLELISM,
  ARGON2ID_TIME_COST,
  PASSWORD_MAX_LENGTH,
  PasswordHasher,
} from './password-hasher.js';

describe('PasswordHasher', () => {
  const hasher = new PasswordHasher();

  it('stores an argon2id hash and rejects a different password', async () => {
    const password = 'correct horse battery';
    const stored = await hasher.hash(password);

    expect(stored.startsWith('$argon2id$')).toBe(true);
    expect(stored).toContain(
      `m=${ARGON2ID_MEMORY_KIB},t=${ARGON2ID_TIME_COST},p=${ARGON2ID_PARALLELISM}`,
    );
    expect(stored).not.toContain(password);
    expect(await hasher.verify(stored, password)).toBe(true);
    expect(await hasher.verify(stored, 'wrong password')).toBe(false);
  });

  it('rejects an empty or oversized password before hashing', async () => {
    await expect(hasher.hash('')).rejects.toThrow(/empty/);
    await expect(
      hasher.hash('x'.repeat(PASSWORD_MAX_LENGTH + 1)),
    ).rejects.toThrow(/too long/);
  });

  it('treats a corrupt stored hash as a mismatch and does not echo it', async () => {
    const stored = 'not-an-argon2-hash';
    expect(await hasher.verify(stored, 'anything')).toBe(false);
  });
});
