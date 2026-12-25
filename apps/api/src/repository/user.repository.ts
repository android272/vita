import { Injectable } from '@nestjs/common';
import type { Prisma, User } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { deactivatedState, reactivatedState } from './account-state.js';
import { upsertPasswordCredential } from './auth-credential.js';
import {
  isUniqueConstraintError,
  uniqueConstraintFields,
} from './prisma-error.js';
import {
  normalizeEmailLookup,
  normalizeLoginIdentifier,
  normalizeNewIdentity,
  normalizeNewUser,
  normalizeUsernameLookup,
  requireUserId,
  type NewIdentityInput,
  type NewUserInput,
} from './user-input.js';

export class UserNotFoundError extends Error {
  readonly id: string;

  constructor(id: string) {
    super(`User ${id} was not found.`);
    this.name = 'UserNotFoundError';
    this.id = id;
  }
}

export class UserAlreadyExistsError extends Error {
  readonly field: 'email' | 'username' | undefined;

  constructor(field: 'email' | 'username' | undefined) {
    super(
      field === undefined
        ? 'A user with that identity already exists.'
        : `A user with that ${field} already exists.`,
    );
    this.name = 'UserAlreadyExistsError';
    this.field = field;
  }
}

/**
 * Instance accounts. `role` is the instance role, not a household role.
 * Reads include inactive accounts.
 * Deactivation keeps the row. Last-admin protection belongs to the admin service.
 * Returned rows include passwordHash for the auth layer. HTTP handlers must
 * send toUserAccount instead, which omits the hash.
 */
@Injectable()
export class UserRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: NewUserInput): Promise<User> {
    const data = normalizeNewUser(input);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            ...data,
            accountState: 'LOGIN_ENABLED',
            active: true,
          },
        });
        await upsertPasswordCredential(tx, user.id, data.passwordHash);
        return user;
      });
    } catch (error: unknown) {
      const field = identityField(error);
      if (field !== undefined || isUniqueConstraintError(error)) {
        throw new UserAlreadyExistsError(field);
      }
      throw error;
    }
  }

  /**
   * Creates a person who cannot sign in. No password is stored.
   * `metadata` is the provisioning placeholder for a later management model.
   */
  async createIdentity(
    input: NewIdentityInput,
    metadata?: Prisma.InputJsonValue,
  ): Promise<User> {
    const data = normalizeNewIdentity(input);
    try {
      return await this.prisma.user.create({
        data: {
          ...data,
          passwordHash: null,
          accountState: 'IDENTITY_ONLY',
          active: true,
          ...(metadata === undefined ? {} : { metadata }),
        },
      });
    } catch (error: unknown) {
      const field = identityField(error);
      if (field !== undefined || isUniqueConstraintError(error)) {
        throw new UserAlreadyExistsError(field);
      }
      throw error;
    }
  }

  async findById(id: string): Promise<User | null> {
    const userId = requireUserId(id);
    return this.prisma.user.findUnique({ where: { id: userId } });
  }

  async findByEmail(email: string): Promise<User | null> {
    const normalized = normalizeEmailLookup(email);
    return this.prisma.user.findUnique({ where: { email: normalized } });
  }

  async findByUsername(username: string): Promise<User | null> {
    const normalized = normalizeUsernameLookup(username);
    return this.prisma.user.findUnique({ where: { username: normalized } });
  }

  /**
   * Every account, including inactive ones, earliest first.
   * HTTP handlers map these through toUserAccount so the hash stays here.
   */
  list(): Promise<User[]> {
    return this.prisma.user.findMany({
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  /**
   * Login lookup. Email when the identifier contains `@`, otherwise username.
   * Includes inactive accounts. The auth layer decides whether they can sign in.
   */
  async findByIdentifier(identifier: string): Promise<User | null> {
    const login = normalizeLoginIdentifier(identifier);
    if (login.kind === 'email') {
      return this.findByEmail(login.value);
    }
    return this.findByUsername(login.value);
  }

  /**
   * Password hash used at login. Prefers AuthCredential, then the deprecated
   * User.passwordHash copy so rows written before this step still sign in.
   */
  async passwordHashForLogin(user: User): Promise<string | null> {
    const credential = await this.prisma.authCredential.findUnique({
      where: { userId_type: { userId: user.id, type: 'PASSWORD' } },
    });
    if (credential !== null) {
      return credential.passwordHash;
    }
    return user.passwordHash;
  }

  async hasPasswordCredential(userId: string): Promise<boolean> {
    const id = requireUserId(userId);
    const credential = await this.prisma.authCredential.findUnique({
      where: { userId_type: { userId: id, type: 'PASSWORD' } },
    });
    if (credential !== null) {
      return true;
    }
    const user = await this.prisma.user.findUnique({ where: { id } });
    return user?.passwordHash !== null && user?.passwordHash !== undefined;
  }

  /** Sets active to false. Succeeds when the member is already inactive. */
  async deactivate(id: string): Promise<User> {
    return this.setActive(id, false);
  }

  /** Sets active to true. Succeeds when the member is already active. */
  async reactivate(id: string): Promise<User> {
    return this.setActive(id, true);
  }

  private async setActive(id: string, active: boolean): Promise<User> {
    const userId = requireUserId(id);
    const existing = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    if (existing === null) {
      throw new UserNotFoundError(userId);
    }
    if (existing.active === active) {
      return existing;
    }
    if (!active) {
      return this.prisma.user.update({
        where: { id: userId },
        data: deactivatedState(),
      });
    }
    const hasPassword = await this.hasPasswordCredential(userId);
    return this.prisma.user.update({
      where: { id: userId },
      data: reactivatedState(hasPassword),
    });
  }
}

/** Maps a unique-constraint failure to the public already-exists error. */
export function userConflict(
  error: unknown,
): UserAlreadyExistsError | undefined {
  if (!isUniqueConstraintError(error)) {
    return undefined;
  }
  return new UserAlreadyExistsError(identityField(error));
}

function identityField(error: unknown): 'email' | 'username' | undefined {
  for (const field of uniqueConstraintFields(error)) {
    if (field === 'email' || field.endsWith('_email_key')) {
      return 'email';
    }
    if (field === 'username' || field.endsWith('_username_key')) {
      return 'username';
    }
  }
  return undefined;
}
