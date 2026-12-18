import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

/** Random cookie token. 32 bytes, base64url, no padding. */
export function createSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Cookie value: token, a dot, and HMAC-SHA256(token, secret) in base64url. */
export function signSessionToken(token: string, secret: string): string {
  const mac = createHmac('sha256', secret).update(token).digest('base64url');
  return `${token}.${mac}`;
}

/**
 * Returns the token when the HMAC matches.
 * A missing or forged signature returns null and does not throw.
 */
export function openSessionToken(
  signed: string,
  secret: string,
): string | null {
  const separator = signed.lastIndexOf('.');
  if (separator <= 0 || separator === signed.length - 1) {
    return null;
  }
  const token = signed.slice(0, separator);
  const mac = signed.slice(separator + 1);
  const expected = createHmac('sha256', secret)
    .update(token)
    .digest('base64url');
  const given = Buffer.from(mac);
  const target = Buffer.from(expected);
  if (given.length !== target.length) {
    return null;
  }
  if (!timingSafeEqual(given, target)) {
    return null;
  }
  return token;
}

/** SHA-256 hex of the raw token. This is what PostgreSQL stores. */
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
