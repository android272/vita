import { Injectable } from '@nestjs/common';
import type { Prisma, SourceRecord } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ReferenceStore } from './reference-data.db.js';

@Injectable()
export class SourceRecordRepository {
  constructor(private readonly prisma: PrismaService) {}

  findBySourceKey(
    sourceCode: string,
    sourceRecordId: string,
    db: ReferenceStore = this.prisma,
  ): Promise<SourceRecord | null> {
    return db.sourceRecord.findUnique({
      where: {
        sourceCode_sourceRecordId: { sourceCode, sourceRecordId },
      },
    });
  }

  findById(
    id: string,
    db: ReferenceStore = this.prisma,
  ): Promise<SourceRecord | null> {
    return db.sourceRecord.findUnique({ where: { id } });
  }

  listForEntity(
    entityId: string,
    db: ReferenceStore = this.prisma,
  ): Promise<SourceRecord[]> {
    return db.sourceRecord.findMany({
      where: { canonicalEntityId: entityId },
      orderBy: [{ sourceCode: 'asc' }, { sourceRecordId: 'asc' }],
    });
  }

  create(
    data: Prisma.SourceRecordCreateInput,
    db: ReferenceStore,
  ): Promise<SourceRecord> {
    return db.sourceRecord.create({ data });
  }

  update(
    id: string,
    data: Prisma.SourceRecordUpdateInput,
    db: ReferenceStore,
  ): Promise<SourceRecord> {
    return db.sourceRecord.update({ where: { id }, data });
  }
}
