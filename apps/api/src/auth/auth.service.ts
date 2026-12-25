import { Inject, Injectable } from '@nestjs/common';
import type {
  AuthProfile,
  HouseholdMembership,
  HouseholdRole,
  HouseholdSummary,
} from '@vita/types';
import type { User } from '../generated/prisma/client.js';
import { HouseholdRepository } from '../repository/household.repository.js';
import {
  toHouseholdMembership,
  toHouseholdSummary,
  toUserAccount,
} from '../repository/user-account.js';
import { canSignIn } from '../repository/account-state.js';
import { SessionRepository } from '../repository/session.repository.js';
import { UserRepository } from '../repository/user.repository.js';
import {
  resolveActiveHousehold,
  type ActiveHouseholdCandidate,
} from './active-household.js';
import { AUTH_OPTIONS, type AuthOptions } from './auth-config.js';
import { SESSION_SECRET } from './auth-config.js';
import { toAuthProfile, type AuthenticatedUser } from './auth-user.js';
import { parseLoginBody } from './login-body.js';
import {
  LOGIN_FACTORS,
  InvalidCredentialsError,
  verifyLoginFactors,
  type LoginFactor,
} from './login-factor.js';
import { loginRateKey, LoginRateLimiter } from './login-rate-limit.js';
import { PasswordHasher } from './password-hasher.js';
import {
  createSessionToken,
  hashSessionToken,
  openSessionToken,
  signSessionToken,
} from './session-token.js';

export interface LoginResult {
  profile: AuthProfile;
  signedToken: string;
}

/**
 * Password login and server-side sessions.
 * Every required login factor must pass before a session row is created.
 * Password is the only factor today. A later TOTP factor is another entry
 * in the factor list.
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly households: HouseholdRepository,
    private readonly passwords: PasswordHasher,
    @Inject(LOGIN_FACTORS) private readonly factors: readonly LoginFactor[],
    private readonly rateLimit: LoginRateLimiter,
    @Inject(SESSION_SECRET) private readonly secret: string,
    @Inject(AUTH_OPTIONS) private readonly options: AuthOptions,
  ) {}

  async login(body: unknown, now = new Date()): Promise<LoginResult> {
    const parsed = parseLoginBody(body);
    const key = loginRateKey(parsed.identifier);
    this.rateLimit.assertAllowed(key);

    const account = await this.users.findByIdentifier(parsed.identifier);
    const storedHash =
      account === null ? null : await this.users.passwordHashForLogin(account);
    const passwordHash =
      storedHash === null ? await this.passwords.dummyHash() : storedHash;

    try {
      await verifyLoginFactors(
        this.factors,
        { passwordHash },
        { password: parsed.password },
      );
    } catch (error: unknown) {
      if (error instanceof InvalidCredentialsError) {
        this.rateLimit.recordFailure(key);
      }
      throw error;
    }

    if (account === null || !canSignIn(account)) {
      this.rateLimit.recordFailure(key);
      throw new InvalidCredentialsError();
    }

    const { candidates, memberships } = await this.membershipsFor(account.id);
    const active = resolveActiveHousehold(candidates, null);
    const token = createSessionToken();
    const expiresAt = new Date(now.getTime() + this.options.ttlSeconds * 1000);
    const session = await this.sessions.create({
      userId: account.id,
      tokenHash: hashSessionToken(token),
      householdId: active?.household.id ?? null,
      expiresAt,
    });
    this.rateLimit.clear(key);

    return {
      profile: toAuthProfile(
        this.toAuthenticated(account, session.id, active, memberships),
      ),
      signedToken: signSessionToken(token, this.secret),
    };
  }

  async logout(
    signedToken: string | undefined,
    now = new Date(),
  ): Promise<void> {
    const session = await this.findSession(signedToken, now);
    if (session === undefined) {
      return;
    }
    await this.sessions.revoke(session.id, now);
  }

  /**
   * Resolves a cookie to the signed-in user.
   * A missing, forged, expired, revoked, or inactive session returns undefined.
   * The active household stays on the session while the membership exists.
   */
  async authenticate(
    signedToken: string | undefined,
    now = new Date(),
  ): Promise<AuthenticatedUser | undefined> {
    const session = await this.findSession(signedToken, now);
    if (session === undefined || !canSignIn(session.user)) {
      return undefined;
    }
    const { candidates, memberships } = await this.membershipsFor(
      session.user.id,
    );
    const active = resolveActiveHousehold(candidates, session.householdId);
    const householdId = active?.household.id ?? null;
    if (session.householdId !== householdId) {
      await this.sessions.setHousehold(session.id, householdId);
    }
    try {
      return this.toAuthenticated(
        session.user,
        session.id,
        active,
        memberships,
      );
    } catch (error: unknown) {
      if (error instanceof InvalidCredentialsError) {
        return undefined;
      }
      throw error;
    }
  }

  private async findSession(signedToken: string | undefined, now: Date) {
    if (signedToken === undefined || signedToken === '') {
      return undefined;
    }
    const token = openSessionToken(signedToken, this.secret);
    if (token === null) {
      return undefined;
    }
    const session = await this.sessions.findActiveByTokenHash(
      hashSessionToken(token),
      now,
    );
    return session ?? undefined;
  }

  private async membershipsFor(userId: string): Promise<{
    candidates: ActiveHouseholdCandidate[];
    memberships: HouseholdMembership[];
  }> {
    const rows = await this.households.listForUser(userId);
    const memberships = rows.map((row) => toHouseholdMembership(row));
    const candidates = memberships.map((membership, index) => {
      const row = rows[index];
      if (row === undefined) {
        throw new Error('Household memberships and rows diverged.');
      }
      return {
        householdId: membership.householdId,
        role: membership.role,
        household: toHouseholdSummary(row.household),
      };
    });
    return { candidates, memberships };
  }

  private toAuthenticated(
    account: User,
    sessionId: string,
    active: { household: HouseholdSummary; role: HouseholdRole } | null,
    memberships: HouseholdMembership[],
  ): AuthenticatedUser {
    const user = toUserAccount(account);
    if (!user.active) {
      throw new InvalidCredentialsError();
    }
    if (!canSignIn(account)) {
      throw new InvalidCredentialsError();
    }
    return {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      active: true,
      sessionId,
      activeHousehold: active?.household ?? null,
      householdRole: active?.role ?? null,
      memberships,
    };
  }
}
