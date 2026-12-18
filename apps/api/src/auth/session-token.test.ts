import { describe, expect, it } from 'vitest';
import {
  createSessionToken,
  hashSessionToken,
  openSessionToken,
  signSessionToken,
} from './session-token.js';

const SECRET = 'test-only-session-secret-do-not-use-live';

describe('session tokens', () => {
  it('signs a token and opens it with the same secret', () => {
    const token = createSessionToken();
    const signed = signSessionToken(token, SECRET);

    expect(signed).not.toContain(SECRET);
    expect(openSessionToken(signed, SECRET)).toBe(token);
    expect(hashSessionToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashSessionToken(token)).not.toBe(token);
    expect(hashSessionToken(token)).not.toBe(signed);
  });

  it('rejects a forged signature and a different secret', () => {
    const signed = signSessionToken(createSessionToken(), SECRET);
    const [token, mac] = signed.split('.');
    expect(
      openSessionToken(`${token}.${mac?.slice(0, -1)}x`, SECRET),
    ).toBeNull();
    expect(openSessionToken(signed, `${SECRET}-other`)).toBeNull();
    expect(openSessionToken('not-a-token', SECRET)).toBeNull();
    expect(openSessionToken('', SECRET)).toBeNull();
  });
});
