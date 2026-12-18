import { describe, expect, it } from 'vitest';
import {
  loginRateKey,
  LoginRateLimitedError,
  LoginRateLimiter,
} from './login-rate-limit.js';

describe('LoginRateLimiter', () => {
  it('blocks a key after the attempt budget and allows it again when the window ends', () => {
    let now = 1_000;
    const limiter = new LoginRateLimiter(2, 60_000, () => now);

    limiter.assertAllowed('ada');
    limiter.recordFailure('ada');
    limiter.assertAllowed('ada');
    limiter.recordFailure('ada');

    expect(() => limiter.assertAllowed('ada')).toThrow(LoginRateLimitedError);
    try {
      limiter.assertAllowed('ada');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(LoginRateLimitedError);
      expect((error as LoginRateLimitedError).retryAfterSeconds).toBe(60);
      expect((error as Error).message).not.toContain('secret');
    }

    limiter.assertAllowed('other');
    now += 60_000;
    limiter.assertAllowed('ada');
  });

  it('clears a key after a successful login', () => {
    const limiter = new LoginRateLimiter(1, 60_000, () => 0);
    limiter.recordFailure('ada');
    expect(() => limiter.assertAllowed('ada')).toThrow(LoginRateLimitedError);
    limiter.clear('ada');
    limiter.assertAllowed('ada');
  });

  it('keys the limit by the identifier, not the password', () => {
    expect(loginRateKey('  Ada@Example.com ')).toBe('ada@example.com');
    expect(loginRateKey('Ada')).toBe('ada');
  });
});
