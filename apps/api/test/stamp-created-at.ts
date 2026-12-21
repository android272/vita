import type { PrismaService } from '../src/prisma/prisma.service.js';

const EPOCH = Date.parse('2020-01-01T00:00:00.000Z');

/**
 * Assigns a strictly increasing createdAt, earliest id first.
 * PostgreSQL now() can be the same microsecond for two inserts.
 * Queries that order by createdAt then id then follow the id, not
 * the order the test inserted the rows.
 */
export async function stampCreatedAt(
  prisma: PrismaService,
  model: 'household' | 'householdMember',
  ids: readonly string[],
): Promise<void> {
  for (let index = 0; index < ids.length; index += 1) {
    const id = ids[index];
    if (id === undefined) {
      throw new Error('Missing id while stamping createdAt.');
    }
    const createdAt = new Date(EPOCH + index * 1000);
    if (model === 'household') {
      await prisma.household.update({ where: { id }, data: { createdAt } });
      continue;
    }
    await prisma.householdMember.update({
      where: { id },
      data: { createdAt },
    });
  }
}
