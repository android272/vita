import { describe, expect, it } from 'vitest';
import {
  InvalidCredentialsError,
  verifyLoginFactors,
  type LoginFactor,
} from './login-factor.js';

describe('verifyLoginFactors', () => {
  it('runs required factors and skips the ones that are not required', async () => {
    const seen: string[] = [];
    const factors: LoginFactor[] = [
      factor('password', true, seen),
      factor('totp', false, seen),
    ];

    await verifyLoginFactors(
      factors,
      { passwordHash: 'hash' },
      { password: 'secret' },
    );

    expect(seen).toEqual(['password']);
  });

  it('stops when a required factor rejects and does not create a later pass', async () => {
    const seen: string[] = [];
    const factors: LoginFactor[] = [
      {
        id: 'totp',
        isRequired: () => true,
        verify: () => {
          seen.push('totp');
          throw new InvalidCredentialsError();
        },
      },
      factor('password', true, seen),
    ];

    await expect(
      verifyLoginFactors(
        factors,
        { passwordHash: 'hash' },
        { password: 'secret' },
      ),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
    expect(seen).toEqual(['totp']);
  });
});

function factor(id: string, required: boolean, seen: string[]): LoginFactor {
  return {
    id,
    isRequired: () => required,
    verify: () => {
      seen.push(id);
      return Promise.resolve();
    },
  };
}
