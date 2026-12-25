import { describe, expect, it } from 'vitest';
import type { User } from '../generated/prisma/client.js';
import type { HouseholdRepository } from '../repository/household.repository.js';
import type { SessionRepository } from '../repository/session.repository.js';
import type { UserRepository } from '../repository/user.repository.js';
import type { ActiveHouseholdCandidate } from './active-household.js';
import type { AuthOptions } from './auth-config.js';
import { AuthService } from './auth.service.js';
import { InvalidCredentialsError, type LoginFactor } from './login-factor.js';
import { LoginRateLimitedError, LoginRateLimiter } from './login-rate-limit.js';
import type { PasswordHasher } from './password-hasher.js';
import { hashSessionToken, openSessionToken } from './session-token.js';

const SECRET = 'test-only-session-secret-do-not-use-live';
const OPTIONS: AuthOptions = {
  ttlSeconds: 3600,
  loginMaxAttempts: 2,
  loginWindowMs: 60_000,
  cookieSecure: false,
};

describe('AuthService', () => {
  it('creates a session for valid credentials and omits the password', async () => {
    const password = 'secret';
    const { service, sessions } = setup();

    const result = await service.login({ identifier: 'Ada', password });

    expect(result.profile.user).toMatchObject({
      username: 'ada',
      role: 'ADMIN',
      active: true,
    });
    expect(result.profile.householdRole).toBe('MEMBER');
    expect(result.profile.activeHousehold).toEqual({
      id: 'home',
      name: 'Home',
    });
    expect(JSON.stringify(result.profile)).not.toContain(password);
    expect(JSON.stringify(result.profile)).not.toContain('passwordHash');
    expect(sessions).toHaveLength(1);
    const token = openSessionToken(result.signedToken, SECRET);
    expect(token).not.toBeNull();
    expect(sessions[0]?.tokenHash).toBe(hashSessionToken(token ?? ''));
    expect(sessions[0]?.tokenHash).not.toBe(result.signedToken);
    expect(sessions[0]?.householdId).toBe('home');
  });

  it('returns the same generic error for a bad password, an unknown user, and an inactive user', async () => {
    const password = 'super-secret-zebra';
    const { service, sessions, users } = setup();
    const inactive = users.get('ada');
    if (inactive === undefined) {
      throw new Error('Missing test user.');
    }
    inactive.active = false;

    const wrong = await rejected(service, { identifier: 'ada', password });
    const unknown = await rejected(service, {
      identifier: 'nobody',
      password,
    });
    const disabled = await rejected(service, {
      identifier: 'ada',
      password: 'secret',
    });

    expect(wrong.message).toBe('Invalid credentials.');
    expect(unknown.message).toBe(wrong.message);
    expect(disabled.message).toBe(wrong.message);
    expect(wrong.message).not.toContain(password);
    expect(sessions).toHaveLength(0);
  });

  it('rate limits repeated failures and clears the key after success', async () => {
    const { service } = setup();

    await rejected(service, { identifier: 'ada', password: 'nope' });
    await rejected(service, { identifier: 'ada', password: 'nope' });
    await expect(
      service.login({ identifier: 'ada', password: 'secret' }),
    ).rejects.toBeInstanceOf(LoginRateLimitedError);

    const other = setup();
    await rejected(other.service, { identifier: 'ada', password: 'nope' });
    await other.service.login({ identifier: 'ada', password: 'secret' });
    const afterSuccess = await rejected(other.service, {
      identifier: 'ada',
      password: 'nope',
    });
    expect(afterSuccess).toBeInstanceOf(InvalidCredentialsError);
  });

  it('refuses a session when another required factor rejects', async () => {
    const totp: LoginFactor = {
      id: 'totp',
      isRequired: () => true,
      verify: () => Promise.reject(new InvalidCredentialsError()),
    };
    const { service, sessions } = setup([passwordFactor(), totp]);

    await expect(
      service.login({ identifier: 'ada', password: 'secret' }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
    expect(sessions).toHaveLength(0);
  });

  it('revokes the session on logout and follows the active household', async () => {
    const harness = setup();
    const result = await harness.service.login({
      identifier: 'ada',
      password: 'secret',
    });
    const signed = result.signedToken;

    harness.memberships.splice(0, 1);
    const moved = await harness.service.authenticate(signed);
    expect(moved?.activeHousehold).toEqual({ id: 'later', name: 'Later' });
    expect(moved?.householdRole).toBe('ADMIN');
    expect(moved?.role).toBe('ADMIN');
    expect(harness.sessions[0]?.householdId).toBe('later');

    await harness.service.logout(signed);
    expect(harness.sessions[0]?.revokedAt).toBeInstanceOf(Date);
    expect(await harness.service.authenticate(signed)).toBeUndefined();
    expect(
      await harness.service.authenticate(`${signed}tampered`),
    ).toBeUndefined();
  });
});

function passwordFactor(): LoginFactor {
  return {
    id: 'password',
    isRequired: () => true,
    verify: (subject, proof) => {
      if (subject.passwordHash !== `hash:${String(proof.password)}`) {
        return Promise.reject(new InvalidCredentialsError());
      }
      return Promise.resolve();
    },
  };
}

async function rejected(
  service: AuthService,
  body: { identifier: string; password: string },
): Promise<Error> {
  try {
    await service.login(body);
  } catch (error: unknown) {
    if (error instanceof Error) {
      return error;
    }
  }
  throw new Error('Expected login to fail.');
}

function setup(factors: readonly LoginFactor[] = [passwordFactor()]): {
  service: AuthService;
  sessions: StoredSession[];
  users: Map<string, User>;
  memberships: ActiveHouseholdCandidate[];
} {
  const ada = fakeUser();
  const users = new Map<string, User>([['ada', ada]]);
  const sessions: StoredSession[] = [];
  const memberships: ActiveHouseholdCandidate[] = [
    {
      householdId: 'home',
      role: 'MEMBER',
      household: { id: 'home', name: 'Home' },
    },
    {
      householdId: 'later',
      role: 'ADMIN',
      household: { id: 'later', name: 'Later' },
    },
  ];

  const userRepo = {
    findByIdentifier: (identifier: string) => {
      const key = identifier.trim().toLowerCase();
      for (const user of users.values()) {
        if (user.email === key || user.username === key) {
          return Promise.resolve(user);
        }
      }
      return Promise.resolve(null);
    },
    passwordHashForLogin: (user: User) => Promise.resolve(user.passwordHash),
  } as unknown as UserRepository;

  const sessionRepo = {
    create: (input: {
      userId: string;
      tokenHash: string;
      householdId: string | null;
      expiresAt: Date;
    }) => {
      const row: StoredSession = {
        id: `session-${sessions.length + 1}`,
        revokedAt: null,
        ...input,
      };
      sessions.push(row);
      return Promise.resolve(row);
    },
    findActiveByTokenHash: (tokenHash: string, now: Date) => {
      const row = sessions.find(
        (session) =>
          session.tokenHash === tokenHash &&
          session.revokedAt === null &&
          session.expiresAt > now,
      );
      if (row === undefined) {
        return Promise.resolve(null);
      }
      const user = [...users.values()].find(
        (account) => account.id === row.userId,
      );
      if (user === undefined) {
        return Promise.resolve(null);
      }
      return Promise.resolve({ ...row, user });
    },
    revoke: (id: string, now: Date) => {
      const row = sessions.find((session) => session.id === id);
      if (row !== undefined && row.revokedAt === null) {
        row.revokedAt = now;
      }
      return Promise.resolve();
    },
    setHousehold: (id: string, householdId: string | null) => {
      const row = sessions.find((session) => session.id === id);
      if (row === undefined) {
        return Promise.reject(new Error(`Missing session ${id}.`));
      }
      row.householdId = householdId;
      return Promise.resolve();
    },
  } as unknown as SessionRepository;

  const householdRepo = {
    listForUser: () => {
      return Promise.resolve(
        memberships.map((membership) => ({
          id: `member-${membership.householdId}`,
          userId: ada.id,
          householdId: membership.householdId,
          role: membership.role,
          createdAt: new Date(0),
          updatedAt: new Date(0),
          household: {
            id: membership.household.id,
            name: membership.household.name,
            createdAt: new Date(0),
            updatedAt: new Date(0),
          },
        })),
      );
    },
  } as unknown as HouseholdRepository;

  const passwords = {
    dummyHash: () => Promise.resolve('hash:dummy'),
  } as PasswordHasher;

  const service = new AuthService(
    userRepo,
    sessionRepo,
    householdRepo,
    passwords,
    factors,
    new LoginRateLimiter(OPTIONS.loginMaxAttempts, OPTIONS.loginWindowMs),
    SECRET,
    OPTIONS,
  );

  return { service, sessions, users, memberships };
}

interface StoredSession {
  id: string;
  userId: string;
  tokenHash: string;
  householdId: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
}

function fakeUser(): User {
  return {
    id: 'user-1',
    email: 'ada@example.com',
    username: 'ada',
    displayName: 'Ada',
    role: 'ADMIN',
    active: true,
    accountState: 'LOGIN_ENABLED',
    passwordHash: 'hash:secret',
    metadata: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };
}
