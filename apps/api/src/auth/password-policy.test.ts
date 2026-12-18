import { describe, expect, it } from 'vitest';
import {
  GENERATED_PASSWORD_LENGTH,
  PASSWORD_MIN_LENGTH,
  WeakPasswordError,
  assertPasswordPolicy,
  generateStrongPassword,
  resolveNewPassword,
} from './password-policy.js';

const identity = {
  email: 'ada@example.com',
  username: 'ada',
  displayName: 'Ada Lovelace',
};

describe('password policy', () => {
  it('rejects a short password without echoing it', () => {
    const password = 'short-pass';
    expect(() => assertPasswordPolicy(password, identity)).toThrow(
      WeakPasswordError,
    );
    expect(() => assertPasswordPolicy(password, identity)).toThrow(
      new RegExp(`${PASSWORD_MIN_LENGTH}`),
    );
    expect(() => assertPasswordPolicy(password, identity)).not.toThrow(
      new RegExp(password),
    );
  });

  it('rejects guessable passwords without echoing them', () => {
    const guesses = [
      'password123',
      'password123456',
      'pass word 123',
      'administrator',
      'changeme1234',
      'vita123456',
      'qwerty123456',
      '123456789012',
      'aaaaaaaaaaaa',
      '            ',
    ];
    for (const guess of guesses) {
      let message = '';
      try {
        assertPasswordPolicy(guess, identity);
      } catch (error: unknown) {
        expect(error).toBeInstanceOf(WeakPasswordError);
        message = error instanceof Error ? error.message : '';
      }
      expect(message).toMatch(/too easy to guess|at least/);
      const leaked = guess.trim().toLowerCase();
      if (leaked !== '') {
        expect(message.toLowerCase()).not.toContain(leaked);
      }
    }
  });

  it('rejects a password that matches the email, username, or display name', () => {
    expect(() => assertPasswordPolicy('Ada Lovelace', identity)).toThrow(
      /must not match/,
    );
    expect(() => assertPasswordPolicy('ada@example.com', identity)).toThrow(
      /must not match/,
    );
    expect(() => assertPasswordPolicy('ada         ', identity)).toThrow(
      /must not match/,
    );
    expect(() => assertPasswordPolicy('Ada Lovelace', identity)).not.toThrow(
      /Ada Lovelace/,
    );
  });

  it('accepts a long passphrase that is not the account identity', () => {
    expect(() =>
      assertPasswordPolicy('correct horse battery staple', identity),
    ).not.toThrow();
  });

  it('never fills in a default password when the caller omits one', () => {
    const first = resolveNewPassword(undefined, identity);
    const second = resolveNewPassword(undefined, identity);
    const blocked = [
      'password',
      'password123',
      'admin',
      'changeme',
      'vita',
      'secret',
      'qwerty',
      'default',
      'ada',
      'ada lovelace',
      'ada@example.com',
    ];

    expect(first.source).toBe('generated');
    expect(second.source).toBe('generated');
    expect(first.password).not.toBe(second.password);
    expect(first.password).toHaveLength(GENERATED_PASSWORD_LENGTH);
    expect(() => assertPasswordPolicy(first.password, identity)).not.toThrow();
    expect(() => assertPasswordPolicy(second.password, identity)).not.toThrow();
    for (const guess of blocked) {
      expect(first.password.toLowerCase()).not.toBe(guess);
      expect(second.password.toLowerCase()).not.toBe(guess);
    }
    expect(first.password).toMatch(/[a-z]/);
    expect(first.password).toMatch(/[A-Z]/);
    expect(first.password).toMatch(/[0-9]/);
    expect(first.password).toMatch(/[^A-Za-z0-9]/);
  });

  it('keeps a caller password that meets the policy and rejects a weak one', () => {
    const chosen = 'correct-horse-battery';
    expect(resolveNewPassword(chosen, identity)).toEqual({
      source: 'provided',
      password: chosen,
    });

    let message = '';
    try {
      resolveNewPassword('changeme', identity);
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(WeakPasswordError);
      message = error instanceof Error ? error.message : '';
    }
    expect(message).toMatch(/at least|too easy to guess/);
    expect(message).not.toContain('changeme');
  });

  it('builds a generated password from the full character classes', () => {
    const password = generateStrongPassword();
    expect(password).toHaveLength(GENERATED_PASSWORD_LENGTH);
    expect(password).not.toMatch(/[0OIl1]/);
  });
});
