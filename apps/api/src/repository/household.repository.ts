import { Injectable } from '@nestjs/common';
import type { HouseholdRole } from '@vita/types';
import type { Household, HouseholdMember } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireHouseholdName } from './household-name.js';
import {
  requireHouseholdId,
  requireHouseholdRole,
} from './household-member-input.js';
import { isUniqueConstraintError } from './prisma-error.js';
import { requireUserId } from './user-input.js';
import { UserNotFoundError } from './user.repository.js';

export class HouseholdNotFoundError extends Error {
  readonly id: string | undefined;

  constructor(id?: string) {
    super(
      id === undefined
        ? 'This instance has no household.'
        : `Household ${id} was not found.`,
    );
    this.name = 'HouseholdNotFoundError';
    this.id = id;
  }
}

export class HouseholdMembershipExistsError extends Error {
  readonly userId: string;
  readonly householdId: string;

  constructor(userId: string, householdId: string) {
    super(`User ${userId} is already a member of household ${householdId}.`);
    this.name = 'HouseholdMembershipExistsError';
    this.userId = userId;
    this.householdId = householdId;
  }
}

export interface AddHouseholdMemberInput {
  userId: string;
  householdId: string;
  role: HouseholdRole;
}

/**
 * Households and memberships.
 * `ensureDefault` is the Phase 1 bootstrap: it creates the earliest household
 * when the instance has none, and otherwise returns that household without
 * renaming it. `create` adds another household. PostgreSQL does not limit
 * the table to one row.
 * User.role is the instance role. HouseholdMember.role is the role inside
 * one household.
 */
@Injectable()
export class HouseholdRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Earliest household. Phase 1 treats this as the default household. */
  findDefault(): Promise<Household | null> {
    return this.prisma.household.findFirst({
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  async findById(id: string): Promise<Household | null> {
    const householdId = requireHouseholdId(id);
    return this.prisma.household.findUnique({ where: { id: householdId } });
  }

  list(): Promise<Household[]> {
    return this.prisma.household.findMany({
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  async create(name: string): Promise<Household> {
    const householdName = requireHouseholdName(name);
    return this.prisma.household.create({ data: { name: householdName } });
  }

  /**
   * Creates the default household when the instance has none.
   * A later call returns the earliest household and leaves its name unchanged.
   * An advisory lock keeps two concurrent first-run calls on one row.
   * Creating another household is `create`.
   */
  async ensureDefault(name: string): Promise<Household> {
    const householdName = requireHouseholdName(name);
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('vita.default-household')::bigint)`;
      const existing = await tx.household.findFirst({
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      if (existing !== null) {
        return existing;
      }
      return tx.household.create({ data: { name: householdName } });
    });
  }

  async rename(id: string, name: string): Promise<Household> {
    const householdId = requireHouseholdId(id);
    const householdName = requireHouseholdName(name);
    const existing = await this.prisma.household.findUnique({
      where: { id: householdId },
    });
    if (existing === null) {
      throw new HouseholdNotFoundError(householdId);
    }
    if (existing.name === householdName) {
      return existing;
    }
    return this.prisma.household.update({
      where: { id: householdId },
      data: { name: householdName },
    });
  }

  async addMember(input: AddHouseholdMemberInput): Promise<HouseholdMember> {
    const userId = requireUserId(input.userId);
    const householdId = requireHouseholdId(input.householdId);
    const role = requireHouseholdRole(input.role);
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (user === null) {
      throw new UserNotFoundError(userId);
    }
    const household = await this.prisma.household.findUnique({
      where: { id: householdId },
    });
    if (household === null) {
      throw new HouseholdNotFoundError(householdId);
    }
    try {
      return await this.prisma.householdMember.create({
        data: { userId, householdId, role },
      });
    } catch (error: unknown) {
      if (isUniqueConstraintError(error)) {
        throw new HouseholdMembershipExistsError(userId, householdId);
      }
      throw error;
    }
  }

  async findMembership(
    userId: string,
    householdId: string,
  ): Promise<HouseholdMember | null> {
    const memberUserId = requireUserId(userId);
    const memberHouseholdId = requireHouseholdId(householdId);
    return this.prisma.householdMember.findUnique({
      where: {
        userId_householdId: {
          userId: memberUserId,
          householdId: memberHouseholdId,
        },
      },
    });
  }

  /**
   * Memberships for one user, earliest household first.
   * Login uses the first row as the active household when the session
   * does not already point at a household this user still belongs to.
   */
  listForUser(
    userId: string,
  ): Promise<Array<HouseholdMember & { household: Household }>> {
    const memberUserId = requireUserId(userId);
    return this.prisma.householdMember.findMany({
      where: { userId: memberUserId },
      include: { household: true },
      orderBy: [
        { household: { createdAt: 'asc' } },
        { household: { id: 'asc' } },
      ],
    });
  }

  async listMembers(householdId: string): Promise<HouseholdMember[]> {
    const memberHouseholdId = requireHouseholdId(householdId);
    const household = await this.prisma.household.findUnique({
      where: { id: memberHouseholdId },
    });
    if (household === null) {
      throw new HouseholdNotFoundError(memberHouseholdId);
    }
    return this.prisma.householdMember.findMany({
      where: { householdId: memberHouseholdId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }
}
