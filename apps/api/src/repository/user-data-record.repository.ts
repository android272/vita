import { Injectable } from '@nestjs/common';
import type { Prisma, UserDataRecord } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { whereNotDeleted } from './where-active.js';

export interface CreateUserDataRecordInput {
  label: string;
  createdById?: string;
  metadata?: Prisma.InputJsonValue;
}

export class RecordNotFoundError extends Error {
  readonly id: string;

  constructor(id: string) {
    super(`User data record ${id} was not found.`);
    this.name = 'RecordNotFoundError';
    this.id = id;
  }
}

@Injectable()
export class UserDataRecordRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(input: CreateUserDataRecordInput): Promise<UserDataRecord> {
    const label = input.label.trim();
    if (label === '') {
      throw new Error('User data record label is empty.');
    }

    return this.prisma.userDataRecord.create({
      data: {
        label,
        createdById: input.createdById,
        updatedById: input.createdById,
        metadata: input.metadata,
      },
    });
  }

  findActiveById(id: string): Promise<UserDataRecord | null> {
    return this.prisma.userDataRecord.findFirst({
      where: whereNotDeleted({ id }),
    });
  }

  findActiveByLabel(label: string): Promise<UserDataRecord[]> {
    return this.prisma.userDataRecord.findMany({
      where: whereNotDeleted({ label }),
      orderBy: { createdAt: 'asc' },
    });
  }

  async softDelete(id: string): Promise<UserDataRecord> {
    const existing = await this.findActiveById(id);
    if (existing === null) {
      throw new RecordNotFoundError(id);
    }

    return this.prisma.userDataRecord.update({
      where: { id },
      data: { deletedAt: new Date(), updatedById: existing.createdById },
    });
  }
}
