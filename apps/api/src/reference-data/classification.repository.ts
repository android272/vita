import { Injectable } from '@nestjs/common';
import type {
  ClassificationScheme,
  ClassificationTerm,
  EntityClassification,
  Prisma,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ReferenceStore } from './reference-data.db.js';

@Injectable()
export class ClassificationRepository {
  constructor(private readonly prisma: PrismaService) {}

  findSchemeByCode(
    code: string,
    db: ReferenceStore = this.prisma,
  ): Promise<ClassificationScheme | null> {
    return db.classificationScheme.findUnique({ where: { code } });
  }

  findSchemeById(
    id: string,
    db: ReferenceStore = this.prisma,
  ): Promise<ClassificationScheme | null> {
    return db.classificationScheme.findUnique({ where: { id } });
  }

  createScheme(
    data: Prisma.ClassificationSchemeCreateInput,
    db: ReferenceStore,
  ): Promise<ClassificationScheme> {
    return db.classificationScheme.create({ data });
  }

  findTerm(
    schemeId: string,
    code: string,
    db: ReferenceStore = this.prisma,
  ): Promise<ClassificationTerm | null> {
    return db.classificationTerm.findUnique({
      where: { schemeId_code: { schemeId, code } },
    });
  }

  findTermById(
    id: string,
    db: ReferenceStore = this.prisma,
  ): Promise<ClassificationTerm | null> {
    return db.classificationTerm.findUnique({ where: { id } });
  }

  createTerm(
    data: Prisma.ClassificationTermCreateInput,
    db: ReferenceStore,
  ): Promise<ClassificationTerm> {
    return db.classificationTerm.create({ data });
  }

  updateTerm(
    id: string,
    data: Prisma.ClassificationTermUpdateInput,
    db: ReferenceStore,
  ): Promise<ClassificationTerm> {
    return db.classificationTerm.update({ where: { id }, data });
  }

  listTerms(
    schemeId: string,
    db: ReferenceStore = this.prisma,
  ): Promise<ClassificationTerm[]> {
    return db.classificationTerm.findMany({ where: { schemeId } });
  }

  listForEntity(
    entityId: string,
    db: ReferenceStore = this.prisma,
  ): Promise<EntityClassification[]> {
    return db.entityClassification.findMany({
      where: { entityId },
      orderBy: { createdAt: 'asc' },
    });
  }
}
