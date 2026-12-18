import { Injectable } from '@nestjs/common';
import type { Household } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireHouseholdName } from './household-name.js';
import { isUniqueConstraintError } from './prisma-error.js';

export class HouseholdNotFoundError extends Error {
  constructor() {
    super('This instance has no household.');
    this.name = 'HouseholdNotFoundError';
  }
}

/**
 * The single household on this instance.
 * `ensure` is the bootstrap helper: it inserts the row when missing and
 * otherwise returns the existing row without renaming it.
 * PostgreSQL rejects a second row via the unique `singleton` column.
 */
@Injectable()
export class HouseholdRepository {
  constructor(private readonly prisma: PrismaService) {}

  find(): Promise<Household | null> {
    return this.prisma.household.findFirst({
      orderBy: { createdAt: 'asc' },
    });
  }

  async ensure(name: string): Promise<Household> {
    const householdName = requireHouseholdName(name);
    const existing = await this.find();
    if (existing !== null) {
      return existing;
    }

    try {
      return await this.prisma.household.create({
        data: { name: householdName },
      });
    } catch (error: unknown) {
      if (!isUniqueConstraintError(error)) {
        throw error;
      }
      const winner = await this.find();
      if (winner === null) {
        throw new Error(
          'Household insert hit the single-row constraint, but no household row was found.',
          { cause: error },
        );
      }
      return winner;
    }
  }

  async rename(name: string): Promise<Household> {
    const householdName = requireHouseholdName(name);
    const existing = await this.find();
    if (existing === null) {
      throw new HouseholdNotFoundError();
    }
    if (existing.name === householdName) {
      return existing;
    }
    return this.prisma.household.update({
      where: { id: existing.id },
      data: { name: householdName },
    });
  }
}
