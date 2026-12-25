import { Injectable, Optional } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type {
  CreatedUserResult,
  PasswordResetResult,
  UserAccount,
} from '@vita/types';
import { PasswordHasher } from '../auth/password-hasher.js';
import { resolveNewPassword } from '../auth/password-policy.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { deactivatedState } from '../repository/account-state.js';
import { upsertPasswordCredential } from '../repository/auth-credential.js';
import { requireHouseholdRole } from '../repository/household-member-input.js';
import {
  toHouseholdMembership,
  toUserAccount,
} from '../repository/user-account.js';
import {
  normalizeAccountIdentity,
  normalizeDisplayName,
  normalizeInstanceRole,
  normalizeNewUser,
  requireUserId,
} from '../repository/user-input.js';
import {
  UserNotFoundError,
  UserRepository,
  userConflict,
} from '../repository/user.repository.js';
import { DefaultHouseholdMissingError } from '../setup/setup-errors.js';
import { LastActiveAdminError, removesLastActiveAdmin } from './last-admin.js';
import {
  parseCreateUserBody,
  parseResetPasswordBody,
  parseUpdateUserBody,
} from './user-body.js';

/**
 * Instance user administration.
 * `User.role` is the instance role. New users are also linked to the default
 * household with `HouseholdMember.role`, which is a different column.
 * Phase 1 has one household, so that link is what makes the account usable.
 * Deactivation and password reset revoke open sessions in the same transaction
 * as the account change. Reactivation leaves those sessions revoked.
 */
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UserRepository,
    private readonly passwords: PasswordHasher,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async list(): Promise<UserAccount[]> {
    const users = await this.users.list();
    return users.map((user) => toUserAccount(user));
  }

  async create(
    body: unknown,
    actorUserId?: string,
  ): Promise<CreatedUserResult> {
    const parsed = parseCreateUserBody(body);
    const identity = normalizeAccountIdentity(parsed);
    const role = normalizeInstanceRole(parsed.role);
    const householdRole = requireHouseholdRole(parsed.householdRole ?? role);
    const resolved = resolveNewPassword(parsed.password, identity);
    const passwordHash = await this.passwords.hash(resolved.password);
    const data = normalizeNewUser({
      ...identity,
      role,
      passwordHash,
    });

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const household = await tx.household.findFirst({
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        });
        if (household === null) {
          throw new DefaultHouseholdMissingError();
        }
        const user = await tx.user.create({
          data: {
            ...data,
            accountState: 'LOGIN_ENABLED',
            active: true,
          },
        });
        await upsertPasswordCredential(tx, user.id, data.passwordHash);
        const membership = await tx.householdMember.create({
          data: {
            userId: user.id,
            householdId: household.id,
            role: householdRole,
          },
        });
        if (this.audit !== undefined && actorUserId !== undefined) {
          await this.audit.record(
            {
              actor: { userId: actorUserId, kind: 'USER' },
              action: 'ADMIN_ACTION',
              resourceType: 'user',
              resourceId: user.id,
              moduleId: 'core',
              householdId: household.id,
              ownerUserId: user.id,
              context: 'ADMIN',
              metadata: { adminAction: 'create_user', role: user.role },
            },
            tx,
          );
        }
        return { user, membership };
      });

      const result: CreatedUserResult = {
        user: toUserAccount(created.user),
        membership: toHouseholdMembership(created.membership),
      };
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

  async update(
    id: string,
    body: unknown,
    actorUserId?: string,
  ): Promise<UserAccount> {
    const userId = requireUserId(id);
    const parsed = parseUpdateUserBody(body);
    const displayName =
      parsed.displayName === undefined
        ? undefined
        : normalizeDisplayName(parsed.displayName);
    const role =
      parsed.role === undefined
        ? undefined
        : normalizeInstanceRole(parsed.role);

    const user = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('vita.instance-admins')::bigint)`;
      const existing = await tx.user.findUnique({ where: { id: userId } });
      if (existing === null) {
        throw new UserNotFoundError(userId);
      }
      const nextRole = role ?? existing.role;
      const nextName = displayName ?? existing.displayName;
      const activeAdminCount = await tx.user.count({
        where: { role: 'ADMIN', active: true },
      });
      if (
        removesLastActiveAdmin({
          activeAdminCount,
          targetIsActiveAdmin: existing.role === 'ADMIN' && existing.active,
          remainsActiveAdmin: nextRole === 'ADMIN' && existing.active,
        })
      ) {
        throw new LastActiveAdminError('demote');
      }
      if (nextRole === existing.role && nextName === existing.displayName) {
        return existing;
      }
      const updated = await tx.user.update({
        where: { id: userId },
        data: { displayName: nextName, role: nextRole },
      });
      if (this.audit !== undefined && actorUserId !== undefined) {
        await this.audit.record(
          {
            actor: { userId: actorUserId, kind: 'USER' },
            action:
              nextRole !== existing.role
                ? 'MANAGEMENT_CHANGED'
                : 'ADMIN_ACTION',
            resourceType: 'user',
            resourceId: updated.id,
            moduleId: 'core',
            ownerUserId: updated.id,
            context: 'ADMIN',
            metadata: { adminAction: 'update_user', role: updated.role },
          },
          tx,
        );
      }
      return updated;
    });
    return toUserAccount(user);
  }

  async deactivate(
    id: string,
    now = new Date(),
    actorUserId?: string,
  ): Promise<UserAccount> {
    const userId = requireUserId(id);
    const user = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('vita.instance-admins')::bigint)`;
      const existing = await tx.user.findUnique({ where: { id: userId } });
      if (existing === null) {
        throw new UserNotFoundError(userId);
      }
      const activeAdminCount = await tx.user.count({
        where: { role: 'ADMIN', active: true },
      });
      if (
        removesLastActiveAdmin({
          activeAdminCount,
          targetIsActiveAdmin: existing.role === 'ADMIN' && existing.active,
          remainsActiveAdmin: false,
        })
      ) {
        throw new LastActiveAdminError('deactivate');
      }
      const updated = existing.active
        ? await tx.user.update({
            where: { id: userId },
            data: deactivatedState(),
          })
        : existing;
      await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      });
      if (this.audit !== undefined && actorUserId !== undefined) {
        await this.audit.record(
          {
            actor: { userId: actorUserId, kind: 'USER' },
            action: 'ADMIN_ACTION',
            resourceType: 'user',
            resourceId: updated.id,
            moduleId: 'core',
            ownerUserId: updated.id,
            context: 'ADMIN',
            metadata: { adminAction: 'deactivate_user' },
          },
          tx,
        );
      }
      return updated;
    });
    return toUserAccount(user);
  }

  async reactivate(id: string, actorUserId?: string): Promise<UserAccount> {
    const user = await this.users.reactivate(id);
    if (this.audit !== undefined && actorUserId !== undefined) {
      await this.audit.record({
        actor: { userId: actorUserId, kind: 'USER' },
        action: 'ADMIN_ACTION',
        resourceType: 'user',
        resourceId: user.id,
        moduleId: 'core',
        ownerUserId: user.id,
        context: 'ADMIN',
        metadata: { adminAction: 'reactivate_user' },
      });
    }
    return toUserAccount(user);
  }

  async resetPassword(
    id: string,
    body: unknown,
    now = new Date(),
    actorUserId?: string,
  ): Promise<PasswordResetResult> {
    const userId = requireUserId(id);
    const parsed = parseResetPasswordBody(body);
    const existing = await this.users.findById(userId);
    if (existing === null) {
      throw new UserNotFoundError(userId);
    }
    const resolved = resolveNewPassword(parsed.password, {
      email: existing.email,
      username: existing.username,
      displayName: existing.displayName,
    });
    const passwordHash = await this.passwords.hash(resolved.password);
    if (this.audit === undefined) {
      throw new Error('Password reset requires AuditService.');
    }
    if (actorUserId === undefined || actorUserId.trim() === '') {
      throw new Error('Password reset requires an acting admin.');
    }
    const audit = this.audit;
    const actorId = actorUserId;

    await this.prisma.$transaction(async (tx) => {
      const current = await tx.user.findUnique({ where: { id: userId } });
      if (current === null) {
        throw new UserNotFoundError(userId);
      }
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash },
      });
      await upsertPasswordCredential(tx, userId, passwordHash);
      await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      });
      await audit.record(
        {
          actor: { userId: actorId, kind: 'USER' },
          action: 'ADMIN_ACTION',
          resourceType: 'user',
          resourceId: userId,
          moduleId: 'core',
          ownerUserId: userId,
          context: 'ADMIN',
          metadata: { adminAction: 'password_reset' },
        },
        tx,
      );
    });

    const result: PasswordResetResult = { user: toUserAccount(existing) };
    if (resolved.source === 'generated') {
      result.password = resolved.password;
    }
    return result;
  }
}
