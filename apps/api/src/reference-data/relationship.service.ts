import { Injectable } from '@nestjs/common';
import type { EntityRelationship, Prisma } from '../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  requireActor,
  type ReferenceDataActor,
} from './reference-data.actor.js';
import { ReferenceDataAuthorizer } from './reference-data.authorizer.js';
import { AssociationRepository } from './association.repository.js';
import { withReferenceTransaction } from './reference-data.db.js';
import {
  ReferenceDataReadOnlyError,
  ReferenceDataValidationError,
} from './reference-data.errors.js';
import {
  emptyToNull,
  ReferenceDataRegistry,
} from './reference-data.registry.js';
import { parseAmountRange } from './reference-data.validation.js';
import { ReferenceEntityRepository } from './reference-entity.repository.js';
import { auditActor } from './reference-entity.service.js';
import { ProvenanceService } from './provenance.service.js';
import type { ReferenceProvenance } from './reference-data.types.js';
import { requireVisibleEntity } from './reference-visibility.js';

export interface RelationshipView extends EntityRelationship {
  provenance: ReferenceProvenance;
}

@Injectable()
export class EntityRelationshipService {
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
  ): Promise<RelationshipView[]> {
    const required = requireActor(actor);
    await this.authorizer.assertCanRead(required);
    await requireVisibleEntity(
      this.authorizer,
      required,
      await this.entities.findById(entityId),
      entityId,
    );
    const rows = await this.associations.listRelationships(entityId);
    const views: RelationshipView[] = [];
    for (const row of rows) {
      const from = await this.entities.findById(row.fromEntityId);
      const to = await this.entities.findById(row.toEntityId);
      if (from === null || to === null) {
        continue;
      }
      const fromVisible = await this.authorizer.canAccessCustomEntity(
        required,
        from,
        'read',
      );
      const toVisible = await this.authorizer.canAccessCustomEntity(
        required,
        to,
        'read',
      );
      if (!fromVisible || !toVisible) {
        continue;
      }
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
      fromEntityId: string;
      toEntityId: string;
      relationshipType: string;
      qualifier?: string | null;
      amountMin?: string | null;
      amountMax?: string | null;
      amountUnit?: string | null;
      notes?: string | null;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<EntityRelationship> {
    const required = requireActor(actor);
    await this.authorizer.assertCanWriteCustom(required);
    if (input.fromEntityId === input.toEntityId) {
      throw new ReferenceDataValidationError(
        'A relationship cannot point at the same entity.',
      );
    }
    const amounts = parseAmountRange(input);
    return withReferenceTransaction(this.prisma, tx, async (client) => {
      const from = await requireVisibleEntity(
        this.authorizer,
        required,
        await this.entities.findById(input.fromEntityId, client),
        input.fromEntityId,
        'write',
      );
      const to = await requireVisibleEntity(
        this.authorizer,
        required,
        await this.entities.findById(input.toEntityId, client),
        input.toEntityId,
      );
      if (from.householdId === null) {
        throw new ReferenceDataReadOnlyError();
      }
      const relationshipType = this.registry.requireRelationshipType(
        from.domain,
        input.relationshipType,
      );
      const created = await client.entityRelationship.create({
        data: {
          fromEntityId: from.id,
          toEntityId: to.id,
          relationshipType,
          qualifier: emptyToNull(input.qualifier),
          amountMin: amounts.amountMin,
          amountMax: amounts.amountMax,
          amountUnit: amounts.amountUnit,
          notes: emptyToNull(input.notes),
        },
      });
      await this.audit.record(
        {
          actor: auditActor(required),
          action: 'UPDATED',
          resourceType: 'reference-entity',
          resourceId: from.id,
          moduleId: 'core',
          householdId: from.householdId,
        },
        client,
      );
      return created;
    });
  }
}
