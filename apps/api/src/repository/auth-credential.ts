import type { Prisma } from '../generated/prisma/client.js';

type CredentialWriter = {
  authCredential: {
    upsert: Prisma.TransactionClient['authCredential']['upsert'];
  };
};

/**
 * Writes the PASSWORD credential for a user. User.passwordHash stays in
 * sync as the deprecated copy until a later step drops it.
 */
export async function upsertPasswordCredential(
  db: CredentialWriter,
  userId: string,
  passwordHash: string,
): Promise<void> {
  await db.authCredential.upsert({
    where: { userId_type: { userId, type: 'PASSWORD' } },
    create: {
      userId,
      type: 'PASSWORD',
      passwordHash,
    },
    update: { passwordHash },
  });
}
