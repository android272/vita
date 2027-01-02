import { Injectable } from '@nestjs/common';
import type { Prisma, ReferenceEntity } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { whereNotDeleted } from '../repository/where-active.js';
import type { ReferenceStore } from './reference-data.db.js';

@Injectable()
export class ReferenceEntityRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(
    id: string,
    db: ReferenceStore = this.prisma,
  ): Promise<ReferenceEntity | null> {
    return db.referenceEntity.findFirst({
      where: whereNotDeleted({ id }),
    });
  }

  findManyByIds(
    ids: readonly string[],
    db: ReferenceStore = this.prisma,
  ): Promise<ReferenceEntity[]> {
    if (ids.length === 0) {
      return Promise.resolve([]);
    }
    return db.referenceEntity.findMany({
      where: whereNotDeleted({ id: { in: [...ids] } }),
    });
  }

  create(
    data: Prisma.ReferenceEntityCreateInput,
    db: ReferenceStore,
  ): Promise<ReferenceEntity> {
    return db.referenceEntity.create({ data });
  }

  update(
    id: string,
    data: Prisma.ReferenceEntityUpdateInput,
    db: ReferenceStore,
  ): Promise<ReferenceEntity> {
    return db.referenceEntity.update({ where: { id }, data });
  }
}
