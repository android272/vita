import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';

export type ReferenceStore = PrismaService | Prisma.TransactionClient;

export async function withReferenceTransaction<T>(
  prisma: PrismaService,
  tx: Prisma.TransactionClient | undefined,
  work: (client: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  if (tx !== undefined) {
    return work(tx);
  }
  return prisma.$transaction(async (client) => work(client));
}
