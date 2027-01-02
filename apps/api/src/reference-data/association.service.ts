import { Injectable } from '@nestjs/common';
import type {
  EntityAlias,
  EntityIdentifier,
  Prisma,
} from '../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  requireActor,
  type ReferenceDataActor,
} from './reference-data.actor.js';
import { ReferenceDataAuthorizer } from './reference-data.authorizer.js';
import { AssociationRepository } from './association.repository.js';
import { withReferenceTransaction } from './reference-data.db.js';
import { ReferenceDataReadOnlyError } from './reference-data.errors.js';
import {
  emptyToNull,
  ReferenceDataRegistry,
  requireText,
  requireToken,
} from './reference-data.registry.js';
import { requireSourceLocalKey } from './reference-data.validation.js';
import { ReferenceEntityRepository } from './reference-entity.repository.js';
import { auditActor } from './reference-entity.service.js';
import { ProvenanceService } from './provenance.service.js';
import type { ReferenceProvenance } from './reference-data.types.js';
import { requireVisibleEntity } from './reference-visibility.js';

export interface IdentifierView extends EntityIdentifier {
  provenance: ReferenceProvenance;
}

export interface AliasView extends EntityAlias {
  provenance: ReferenceProvenance;
}

@Injectable()
export class EntityIdentifierService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly associations: AssociationRepository,
    private readonly entities: ReferenceEntityRepository,
    private readonly registry: ReferenceDataRegistry,
    private readonly authorizer: ReferenceDataAuthorizer,
    private readonly provenance: ProvenanceService,
    private readonly audit: AuditService,
  ) {}

  async list(
    actor: ReferenceDataActor,
    entityId: string,
  ): Promise<IdentifierView[]> {
    const required = requireActor(actor);
    await this.authorizer.assertCanRead(required);
    await requireVisibleEntity(
      this.authorizer,
      required,
      await this.entities.findById(entityId),
      entityId,
    );
    const rows = await this.associations.listIdentifiers(entityId);
    const views: IdentifierView[] = [];
    for (const row of rows) {
      views.push({
        ...row,
        provenance: await this.provenance.forSourceRecordId(row.sourceRecordId),
      });
    }
    return views;
  }

  async addCustom(
    actor: ReferenceDataActor,
    input: { entityId: string; scheme: string; value: string },
    tx?: Prisma.TransactionClient,
  ): Promise<EntityIdentifier> {
    const required = requireActor(actor);
    await this.authorizer.assertCanWriteCustom(required);
    return withReferenceTransaction(this.prisma, tx, async (client) => {
      const entity = await requireVisibleEntity(
        this.authorizer,
        required,
        await this.entities.findById(input.entityId, client),
        input.entityId,
        'write',
      );
      if (entity.householdId === null) {
        throw new ReferenceDataReadOnlyError();
      }
      const scheme = this.registry.requireIdentifierScheme(
        entity.domain,
        input.scheme,
      );
      requireSourceLocalKey(null, null);
      const created = await client.entityIdentifier.create({
        data: {
          entityId: entity.id,
          scheme,
          value: requireText(input.value, 'Identifier value'),
        },
      });
      await this.audit.record(
        {
          actor: auditActor(required),
          action: 'UPDATED',
          resourceType: 'reference-entity',
          resourceId: entity.id,
          moduleId: 'core',
          householdId: entity.householdId,
        },
        client,
      );
      return created;
    });
  }
}

@Injectable()
export class EntityAliasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly associations: AssociationRepository,
    private readonly entities: ReferenceEntityRepository,
    private readonly authorizer: ReferenceDataAuthorizer,
    private readonly provenance: ProvenanceService,
    private readonly audit: AuditService,
  ) {}

  async list(
    actor: ReferenceDataActor,
    entityId: string,
  ): Promise<AliasView[]> {
    const required = requireActor(actor);
    await this.authorizer.assertCanRead(required);
    await requireVisibleEntity(
      this.authorizer,
      required,
      await this.entities.findById(entityId),
      entityId,
    );
    const rows = await this.associations.listAliases(entityId);
    const views: AliasView[] = [];
    for (const row of rows) {
      views.push({
        ...row,
        provenance: await this.provenance.forSourceRecordId(row.sourceRecordId),
      });
    }
    return views;
  }

  async addCustom(
    actor: ReferenceDataActor,
    input: {
      entityId: string;
      alias: string;
      aliasType: string;
      locale?: string | null;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<EntityAlias> {
    const required = requireActor(actor);
    await this.authorizer.assertCanWriteCustom(required);
    return withReferenceTransaction(this.prisma, tx, async (client) => {
      const entity = await requireVisibleEntity(
        this.authorizer,
        required,
        await this.entities.findById(input.entityId, client),
        input.entityId,
        'write',
      );
      if (entity.householdId === null) {
        throw new ReferenceDataReadOnlyError();
      }
      const created = await client.entityAlias.create({
        data: {
          entityId: entity.id,
          alias: requireText(input.alias, 'Alias'),
          aliasType: requireToken(input.aliasType, 'Alias type'),
          locale: emptyToNull(input.locale),
        },
      });
      await this.audit.record(
        {
          actor: auditActor(required),
          action: 'UPDATED',
          resourceType: 'reference-entity',
          resourceId: entity.id,
          moduleId: 'core',
          householdId: entity.householdId,
        },
        client,
      );
      return created;
    });
  }
}
