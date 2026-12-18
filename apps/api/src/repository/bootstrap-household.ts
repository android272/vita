import type { Household } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { HouseholdRepository } from './household.repository.js';

/**
 * Phase 1 seed and bootstrap helper.
 * Creates the default household when the instance has none. A later call
 * returns that household and leaves its name unchanged. Additional
 * households are created with HouseholdRepository.create.
 */
export function bootstrapHousehold(
  prisma: PrismaService,
  name: string,
): Promise<Household> {
  return new HouseholdRepository(prisma).ensureDefault(name);
}
