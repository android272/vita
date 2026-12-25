import { Injectable } from '@nestjs/common';
import type { SetupResult, SetupStatus } from '@vita/types';
import { PasswordHasher } from '../auth/password-hasher.js';
import { resolveNewPassword } from '../auth/password-policy.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { upsertPasswordCredential } from '../repository/auth-credential.js';
import { requireHouseholdName } from '../repository/household-name.js';
import {
  toHouseholdMembership,
  toHouseholdSummary,
  toUserAccount,
} from '../repository/user-account.js';
import {
  normalizeAccountIdentity,
  normalizeNewUser,
} from '../repository/user-input.js';
import { userConflict } from '../repository/user.repository.js';
import { instanceUnitSystemEntries } from '../units/unit-system-key.js';
import { parseSetupBody } from './setup-body.js';
import { SetupAlreadyCompleteError } from './setup-errors.js';
import { resolveSetupUnitDefaults } from './setup-unit-system.js';

/**
 * First-run setup. Public until an instance admin exists, then closed.
 * The admin row, the default household, and the household-admin membership
 * commit together. A second caller waits on the advisory lock and then
 * sees the admin, so two setups cannot each create an admin.
 */
@Injectable()
export class SetupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordHasher,
  ) {}

  async status(): Promise<SetupStatus> {
    const admins = await this.prisma.user.count({ where: { role: 'ADMIN' } });
    return { complete: admins > 0 };
  }

  async setup(body: unknown): Promise<SetupResult> {
    const parsed = parseSetupBody(body);
    const identity = normalizeAccountIdentity({
      email: parsed.email,
      username: parsed.username,
      displayName: parsed.displayName,
    });
    const householdName = requireHouseholdName(parsed.householdName);
    const resolved = resolveNewPassword(parsed.password, identity);
    const passwordHash = await this.passwords.hash(resolved.password);
    const data = normalizeNewUser({
      ...identity,
      role: 'ADMIN',
      passwordHash,
    });
    const unitDefaults = resolveSetupUnitDefaults(parsed);

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('vita.setup')::bigint)`;
        const admins = await tx.user.count({ where: { role: 'ADMIN' } });
        if (admins > 0) {
          throw new SetupAlreadyCompleteError();
        }

        const user = await tx.user.create({
          data: {
            ...data,
            accountState: 'LOGIN_ENABLED',
            active: true,
          },
        });
        await upsertPasswordCredential(tx, user.id, data.passwordHash);
        let household = await tx.household.findFirst({
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        });
        if (household === null) {
          household = await tx.household.create({
            data: { name: householdName },
          });
        } else if (household.name !== householdName) {
          household = await tx.household.update({
            where: { id: household.id },
            data: { name: householdName },
          });
        }
        const membership = await tx.householdMember.create({
          data: {
            userId: user.id,
            householdId: household.id,
            role: 'ADMIN',
          },
        });
        for (const entry of instanceUnitSystemEntries(unitDefaults)) {
          await tx.instanceSetting.upsert({
            where: { key: entry.key },
            create: { key: entry.key, value: entry.value },
            update: { value: entry.value },
          });
        }
        return { user, household, membership };
      });

      const result: SetupResult = {
        user: toUserAccount(created.user),
        household: toHouseholdSummary(created.household),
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
}
