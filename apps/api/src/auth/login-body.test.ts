import { describe, expect, it } from 'vitest';
import { InvalidLoginBodyError, parseLoginBody } from './login-body.js';

describe('parseLoginBody', () => {
  it('accepts an identifier and a password', () => {
    expect(
      parseLoginBody({ identifier: '  Ada@Example.com ', password: 'secret' }),
    ).toEqual({ identifier: 'Ada@Example.com', password: 'secret' });
  });

  it('rejects a bad body without repeating the password', () => {
    const password = 'super-secret-zebra';
    try {
      parseLoginBody({ password });
      throw new Error('Expected the login body to be rejected.');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(InvalidLoginBodyError);
      expect((error as Error).message).toBe('Login requires an identifier.');
      expect((error as Error).message).not.toContain(password);
    }

    expect(() => parseLoginBody(null)).toThrow(/must be an object/);
    expect(() => parseLoginBody({ identifier: 'ada' })).toThrow(
      /requires a password/,
    );
    expect(() =>
      parseLoginBody({ identifier: 'ada', password: 'x'.repeat(1025) }),
    ).toThrow(/Password is too long/);
  });
});
