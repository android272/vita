interface AttemptBucket {
  failures: number;
  resetAt: number;
}

export class LoginRateLimitedError extends Error {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super('Too many login attempts. Try again later.');
    this.name = 'LoginRateLimitedError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * Failed logins for one identifier, kept in this API process.
 * A successful login clears that identifier. The window starts at the
 * first failure and lasts `windowMs`.
 */
export class LoginRateLimiter {
  private readonly buckets = new Map<string, AttemptBucket>();

  constructor(
    private readonly maxAttempts: number,
    private readonly windowMs: number,
    private readonly now: () => number = () => Date.now(),
  ) {}

  assertAllowed(key: string): void {
    const retryAfterSeconds = this.retryAfterSeconds(key);
    if (retryAfterSeconds !== undefined) {
      throw new LoginRateLimitedError(retryAfterSeconds);
    }
  }

  recordFailure(key: string): void {
    const now = this.now();
    const existing = this.buckets.get(key);
    if (existing === undefined || now >= existing.resetAt) {
      this.buckets.set(key, { failures: 1, resetAt: now + this.windowMs });
      return;
    }
    existing.failures += 1;
  }

  clear(key: string): void {
    this.buckets.delete(key);
  }

  private retryAfterSeconds(key: string): number | undefined {
    const existing = this.buckets.get(key);
    const now = this.now();
    if (
      existing === undefined ||
      now >= existing.resetAt ||
      existing.failures < this.maxAttempts
    ) {
      return undefined;
    }
    return Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
  }
}

/** Rate-limit key. The password is not part of it. */
export function loginRateKey(identifier: string): string {
  return identifier.trim().toLowerCase();
}
