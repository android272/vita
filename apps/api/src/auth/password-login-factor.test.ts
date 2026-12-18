import { describe, expect, it } from 'vitest';
import { InvalidCredentialsError } from './login-factor.js';
import { PasswordLoginFactor } from './password-login-factor.js';
import type { PasswordHasher } from './password-hasher.js';

describe('PasswordLoginFactor', () => {
  const hasher = {
    verify: (stored: string, password: string) =>
      Promise.resolve(stored === `ok:${password}`),
  } as PasswordHasher;
  const factor = new PasswordLoginFactor(hasher);

  it('is always required and accepts the matching password', async () => {
    expect(factor.id).toBe('password');
    expect(factor.isRequired({ passwordHash: 'ok:secret' })).toBe(true);
    await expect(
      factor.verify({ passwordHash: 'ok:secret' }, { password: 'secret' }),
    ).resolves.toBeUndefined();
  });

  it('rejects a mismatch with a generic error that omits the password', async () => {
    const password = 'super-secret-zebra';
    try {
      await factor.verify({ passwordHash: 'ok:other' }, { password });
      throw new Error('Expected the password factor to reject.');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(InvalidCredentialsError);
      expect((error as Error).message).toBe('Invalid credentials.');
      expect((error as Error).message).not.toContain(password);
    }
  });
});
