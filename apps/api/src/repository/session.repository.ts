import { Injectable } from '@nestjs/common';
import type { Session, User } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface NewSessionRecord {
  userId: string;
  tokenHash: string;
  householdId: string | null;
  expiresAt: Date;
}

export type ActiveSession = Session & { user: User };

/**
 * Server-side sessions. The cookie token is not stored.
 * `findActiveByTokenHash` returns a row that is unrevoked and unexpired.
 */
@Injectable()
export class SessionRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(input: NewSessionRecord): Promise<Session> {
    return this.prisma.session.create({
      data: {
        userId: input.userId,
        tokenHash: input.tokenHash,
        householdId: input.householdId,
        expiresAt: input.expiresAt,
      },
    });
  }

  findActiveByTokenHash(
    tokenHash: string,
    now: Date,
  ): Promise<ActiveSession | null> {
    return this.prisma.session.findFirst({
      where: {
        tokenHash,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      include: { user: true },
    });
  }

  /** Marks the session revoked. A second logout leaves the original time. */
  async revoke(id: string, now: Date): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: now },
    });
  }

  async setHousehold(id: string, householdId: string | null): Promise<void> {
    await this.prisma.session.update({
      where: { id },
      data: { householdId },
    });
  }
}
