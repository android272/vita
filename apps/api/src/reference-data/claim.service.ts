import { Injectable } from '@nestjs/common';
import type { EntityClaim, Prisma } from '../generated/prisma/client.js';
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
} from './reference-data.registry.js';
import { ReferenceEntityRepository } from './reference-entity.repository.js';
import { auditActor } from './reference-entity.service.js';
import { ProvenanceService } from './provenance.service.js';
import type { ReferenceProvenance } from './reference-data.types.js';
import { requireVisibleEntity } from './reference-visibility.js';

export interface ClaimView extends EntityClaim {
  provenance: ReferenceProvenance;
}

@Injectable()
export class EntityClaimService {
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
  ): Promise<ClaimView[]> {
    const required = requireActor(actor);
    await this.authorizer.assertCanRead(required);
    await requireVisibleEntity(
      this.authorizer,
      required,
      await this.entities.findById(entityId),
      entityId,
    );
    const rows = await this.associations.listClaims(entityId);
    const views: ClaimView[] = [];
    for (const row of rows) {
      if (row.subjectEntityId !== null) {
        const subject = await this.entities.findById(row.subjectEntityId);
        if (
          subject === null ||
          !(await this.authorizer.canAccessCustomEntity(
            required,
            subject,
            'read',
          ))
        ) {
          continue;
        }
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
      entityId: string;
      claimType: string;
      subjectEntityId?: string | null;
      severity?: string | null;
      population?: string | null;
      summary: string;
      detail?: string | null;
      evidenceLevel?: string | null;
      citationText?: string | null;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<EntityClaim> {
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
      if (input.subjectEntityId) {
        await requireVisibleEntity(
          this.authorizer,
          required,
          await this.entities.findById(input.subjectEntityId, client),
          input.subjectEntityId,
        );
      }
      const created = await client.entityClaim.create({
        data: {
          entityId: entity.id,
          claimType: this.registry.requireClaimType(
            entity.domain,
            input.claimType,
          ),
          subjectEntityId: input.subjectEntityId ?? null,
          severity: emptyToNull(input.severity),
          population: emptyToNull(input.population),
          summary: requireText(input.summary, 'Claim summary'),
          detail: emptyToNull(input.detail),
          evidenceLevel: emptyToNull(input.evidenceLevel),
          citationText: emptyToNull(input.citationText),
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
