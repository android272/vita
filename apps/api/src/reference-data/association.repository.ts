import { Injectable } from '@nestjs/common';
import type {
  EntityAlias,
  EntityClaim,
  EntityIdentifier,
  EntityRelationship,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ReferenceStore } from './reference-data.db.js';

@Injectable()
export class AssociationRepository {
  constructor(private readonly prisma: PrismaService) {}

  listIdentifiers(
    entityId: string,
    db: ReferenceStore = this.prisma,
  ): Promise<EntityIdentifier[]> {
    return db.entityIdentifier.findMany({
      where: { entityId },
      orderBy: [{ scheme: 'asc' }, { value: 'asc' }],
    });
  }

  listAliases(
    entityId: string,
    db: ReferenceStore = this.prisma,
  ): Promise<EntityAlias[]> {
    return db.entityAlias.findMany({
      where: { entityId },
      orderBy: [{ alias: 'asc' }, { id: 'asc' }],
    });
  }

  listRelationships(
    entityId: string,
    db: ReferenceStore = this.prisma,
  ): Promise<EntityRelationship[]> {
    return db.entityRelationship.findMany({
      where: {
        OR: [{ fromEntityId: entityId }, { toEntityId: entityId }],
      },
      orderBy: [{ relationshipType: 'asc' }, { id: 'asc' }],
    });
  }

  listClaims(
    entityId: string,
    db: ReferenceStore = this.prisma,
  ): Promise<EntityClaim[]> {
    return db.entityClaim.findMany({
      where: { entityId },
      orderBy: [{ claimType: 'asc' }, { id: 'asc' }],
    });
  }
}
