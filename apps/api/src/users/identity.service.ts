import { Injectable, Optional } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { ManagementService } from '../authorization/management.service.js';
import type { ProvisionManagerInput } from '../authorization/management.service.js';
import type { Prisma, User } from '../generated/prisma/client.js';
import { PasswordHasher } from '../auth/password-hasher.js';
import { resolveNewPassword } from '../auth/password-policy.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { upsertPasswordCredential } from '../repository/auth-credential.js';
import {
  normalizeEmail,
  normalizeNewIdentity,
  normalizeUsername,
  requireLoginIdentity,
  requireUserId,
} from '../repository/user-input.js';
import {
  UserNotFoundError,
  UserRepository,
  userConflict,
} from '../repository/user.repository.js';

export class IdentityActivationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IdentityActivationError';
  }
}

export interface CreateIdentityInput {
  displayName: string;
  email?: string | null;
  username?: string | null;
  role?: 'ADMIN' | 'MEMBER';
  householdId?: string;
  householdRole?: 'ADMIN' | 'MEMBER';
  /**
   * Initial managers for an IDENTITY_ONLY identity. Each entry is a user
   * id or `{ managerUserId }`. Relationships are flagged for review when
   * the person activates login.
   */
  provisioning?: Prisma.InputJsonValue;
}

export interface ActivateLoginInput {
  password?: string | null;
  email?: string | null;
  username?: string | null;
}

export interface ActivateLoginResult {
  user: User;
  password?: string;
}

/**
 * Non-login User identities and later login activation.
 * Activation keeps the same user id and every record that already points at it.
 */
@Injectable()
export class IdentityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UserRepository,
    private readonly passwords: PasswordHasher,
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly management?: ManagementService,
  ) {}

  async createIdentity(
    input: CreateIdentityInput,
    actorUserId?: string,
  ): Promise<User> {
    const data = normalizeNewIdentity({
      displayName: input.displayName,
      email: input.email,
      username: input.username,
      role: input.role ?? 'MEMBER',
    });
    const metadata =
      input.provisioning === undefined
        ? { provisioning: { managers: [] } }
        : { provisioning: input.provisioning };

    try {
      return await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            ...data,
            passwordHash: null,
            accountState: 'IDENTITY_ONLY',
            active: true,
            metadata,
          },
        });
        if (input.householdId !== undefined) {
          await tx.householdMember.create({
            data: {
              userId: user.id,
              householdId: input.householdId,
              role: input.householdRole ?? data.role,
            },
          });
        }
        if (this.audit !== undefined) {
          await this.audit.record(
            {
              actor:
                actorUserId === undefined
                  ? {
                      userId: null,
                      kind: 'SYSTEM',
                      process: 'identity.provision',
                    }
                  : { userId: actorUserId, kind: 'USER' },
              action: 'ADMIN_ACTION',
              resourceType: 'user',
              resourceId: user.id,
              moduleId: 'core',
              householdId: input.householdId ?? null,
              ownerUserId: user.id,
              context: 'ADMIN',
              metadata: {
                adminAction: 'provision_identity',
                accountState: 'IDENTITY_ONLY',
              },
            },
            tx,
          );
        }
        if (this.management !== undefined) {
          const managers = parseProvisionManagers(input.provisioning);
          if (managers.length > 0) {
            const grantedById = actorUserId ?? managers[0]?.managerUserId;
            if (grantedById === undefined) {
              throw new IdentityActivationError(
                'Initial managers require a grantor.',
              );
            }
            await this.management.establishInitialManagers(tx, {
              subjectUserId: user.id,
              grantedById,
              managers,
            });
          }
        }
        return user;
      });
    } catch (error: unknown) {
      const conflict = userConflict(error);
      if (conflict !== undefined) {
        throw conflict;
      }
      throw error;
    }
  }

  /**
   * Adds password login to an existing identity. The user id does not change.
   */
  async activateLogin(
    id: string,
    input: ActivateLoginInput,
    actorUserId?: string,
  ): Promise<ActivateLoginResult> {
    const userId = requireUserId(id);
    const existing = await this.users.findById(userId);
    if (existing === null) {
      throw new UserNotFoundError(userId);
    }
    if (existing.accountState !== 'IDENTITY_ONLY') {
      throw new IdentityActivationError(
        'Login can be activated only for an identity that cannot sign in yet.',
      );
    }
    if (!existing.active) {
      throw new IdentityActivationError(
        'A deactivated identity cannot activate login.',
      );
    }

    const nextEmail =
      input.email === undefined ? existing.email : normalizeEmail(input.email);
    const nextUsername =
      input.username === undefined
        ? existing.username
        : normalizeUsername(input.username);
    requireLoginIdentity({ email: nextEmail, username: nextUsername });

    const resolved = resolveNewPassword(input.password ?? undefined, {
      email: nextEmail,
      username: nextUsername,
      displayName: existing.displayName,
    });
    const passwordHash = await this.passwords.hash(resolved.password);

    try {
      const user = await this.prisma.$transaction(async (tx) => {
        const current = await tx.user.findUnique({ where: { id: userId } });
        if (current === null) {
          throw new UserNotFoundError(userId);
        }
        if (current.accountState !== 'IDENTITY_ONLY') {
          throw new IdentityActivationError(
            'Login can be activated only for an identity that cannot sign in yet.',
          );
        }
        const updated = await tx.user.update({
          where: { id: userId },
          data: {
            email: nextEmail,
            username: nextUsername,
            passwordHash,
            accountState: 'LOGIN_ENABLED',
            active: true,
          },
        });
        await upsertPasswordCredential(tx, userId, passwordHash);
        if (this.management !== undefined) {
          await this.management.flagForLoginReview(
            tx,
            userId,
            actorUserId ?? userId,
          );
        }
        if (this.audit !== undefined) {
          await this.audit.record(
            {
              actor:
                actorUserId === undefined
                  ? { userId: userId, kind: 'USER' }
                  : { userId: actorUserId, kind: 'USER' },
              action: 'ADMIN_ACTION',
              resourceType: 'user',
              resourceId: userId,
              moduleId: 'core',
              ownerUserId: userId,
              context: 'ADMIN',
              metadata: {
                adminAction: 'activate_login',
                accountState: 'LOGIN_ENABLED',
              },
            },
            tx,
          );
        }
        return updated;
      });
      const result: ActivateLoginResult = { user };
      if (resolved.source === 'generated') {
        result.password = resolved.password;
      }
      return result;
    } catch (error: unknown) {
      const conflict = userConflict(error);
      if (conflict !== undefined) {
        throw conflict;
      }
      throw error;
    }
  }
}

function parseProvisionManagers(
  value: Prisma.InputJsonValue | undefined,
): ProvisionManagerInput[] {
  if (value === undefined || value === null || typeof value !== 'object') {
    return [];
  }
  if (Array.isArray(value)) {
    return [];
  }
  const record = value as { managers?: unknown };
  if (!Array.isArray(record.managers)) {
    return [];
  }
  const managers: ProvisionManagerInput[] = [];
  for (const entry of record.managers) {
    if (typeof entry === 'string' && entry.trim() !== '') {
      managers.push({ managerUserId: entry.trim() });
      continue;
    }
    if (typeof entry === 'object' && entry !== null && !Array.isArray(entry)) {
      const item = entry as { userId?: unknown; managerUserId?: unknown };
      const id =
        typeof item.managerUserId === 'string'
          ? item.managerUserId
          : typeof item.userId === 'string'
            ? item.userId
            : '';
      if (id.trim() !== '') {
        managers.push({ managerUserId: id.trim() });
      }
    }
  }
  return managers;
}
