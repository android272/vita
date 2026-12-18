import type { Household } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { HouseholdRepository } from './household.repository.js';

/**
 * Seed and bootstrap helper for the one household row.
 * Creates the row when the instance has none. A later call returns that row
 * and leaves its name unchanged. The database still rejects a second insert.
 */
export function bootstrapHousehold(
  prisma: PrismaService,
  name: string,
): Promise<Household> {
  return new HouseholdRepository(prisma).ensure(name);
}
