import { Injectable } from '@nestjs/common';
import type { Prisma, ReferenceEntity } from '../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import { systemActor, userActor } from '../audit/audit-types.js';
import { REFERENCE_ENTITY_RESOURCE } from '../authorization/reference-import-access.js';
import { PrivacyControllerService } from '../authorization/privacy-controller.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  actorUserId,
  requireActor,
  type ReferenceDataActor,
} from './reference-data.actor.js';
import { ReferenceDataAuthorizer } from './reference-data.authorizer.js';
import { withReferenceTransaction } from './reference-data.db.js';
import { ReferenceDataReadOnlyError } from './reference-data.errors.js';
import {
  ReferenceDataRegistry,
  requireText,
} from './reference-data.registry.js';
import type {
  CustomEntityDraft,
  CustomEntityUpdate,
  ReferenceEntityView,
} from './reference-data.types.js';
import { emptyToNull } from './reference-data.registry.js';
import { ReferenceEntityRepository } from './reference-entity.repository.js';
import { ProvenanceService } from './provenance.service.js';
import { requireVisibleEntity } from './reference-visibility.js';

@Injectable()
export class ReferenceEntityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entities: ReferenceEntityRepository,
    private readonly registry: ReferenceDataRegistry,
    private readonly authorizer: ReferenceDataAuthorizer,
    private readonly provenance: ProvenanceService,
    private readonly audit: AuditService,
    private readonly privacy: PrivacyControllerService,
  ) {}

  async get(
    actor: ReferenceDataActor,
    id: string,
  ): Promise<ReferenceEntityView> {
    const required = requireActor(actor);
    await this.authorizer.assertCanRead(required);
    const entity = await requireVisibleEntity(
      this.authorizer,
      required,
      await this.entities.findById(id),
      id,
    );
    return this.toView(required, entity);
  }

  async createCustom(
    actor: ReferenceDataActor,
    draft: CustomEntityDraft,
    tx?: Prisma.TransactionClient,
  ): Promise<ReferenceEntityView> {
    const required = requireActor(actor);
    await this.authorizer.assertCanWriteCustom(required);
    if (required.kind !== 'user') {
      throw new ReferenceDataReadOnlyError();
    }
    const domain = this.registry.requireDomain(draft.domain);
    const entityKind = this.registry.requireEntityKind(
      domain,
      draft.entityKind,
    );
    const canonicalName = requireText(draft.canonicalName, 'Canonical name');
    const created = await withReferenceTransaction(
      this.prisma,
      tx,
      async (client) => {
        const entity = await this.entities.create(
          {
            entityKind,
            domain,
            canonicalName,
            scientificName: emptyToNull(draft.scientificName),
            description: emptyToNull(draft.description),
            household: { connect: { id: required.householdId } },
            createdBy: { connect: { id: required.userId } },
            updatedBy: { connect: { id: required.userId } },
            ...(draft.metadata === undefined
              ? {}
              : { metadata: draft.metadata }),
          },
          client,
        );
        await this.audit.record(
          {
            actor: userActor(required.userId),
            action: 'CREATED',
            resourceType: REFERENCE_ENTITY_RESOURCE,
            resourceId: entity.id,
            moduleId: 'core',
            householdId: required.householdId,
          },
          client,
        );
        return entity;
      },
    );
    await this.privacy.ensureController({
      householdId: required.householdId,
      moduleId: 'core',
      resourceType: REFERENCE_ENTITY_RESOURCE,
      resourceId: created.id,
      createdById: required.userId,
    });
    return this.toView(required, created);
  }

  async updateCustom(
    actor: ReferenceDataActor,
    id: string,
    update: CustomEntityUpdate,
    tx?: Prisma.TransactionClient,
  ): Promise<ReferenceEntityView> {
    const required = requireActor(actor);
    await this.authorizer.assertCanWriteCustom(required);
    if (required.kind !== 'user') {
      throw new ReferenceDataReadOnlyError();
    }
    const current = await requireVisibleEntity(
      this.authorizer,
      required,
      await this.entities.findById(id),
      id,
      'write',
    );
    if (current.householdId === null) {
      throw new ReferenceDataReadOnlyError();
    }
    const updated = await withReferenceTransaction(
      this.prisma,
      tx,
      async (client) => {
        const entity = await this.entities.update(
          id,
          {
            ...(update.canonicalName === undefined
              ? {}
              : {
                  canonicalName: requireText(
                    update.canonicalName,
                    'Canonical name',
                  ),
                }),
            ...(update.scientificName === undefined
              ? {}
              : { scientificName: emptyToNull(update.scientificName) }),
            ...(update.description === undefined
              ? {}
              : { description: emptyToNull(update.description) }),
            ...(update.metadata === undefined
              ? {}
              : { metadata: update.metadata ?? undefined }),
            updatedBy: { connect: { id: required.userId } },
          },
          client,
        );
        await this.audit.record(
          {
            actor: userActor(required.userId),
            action: 'UPDATED',
            resourceType: REFERENCE_ENTITY_RESOURCE,
            resourceId: entity.id,
            moduleId: 'core',
            householdId: required.householdId,
          },
          client,
        );
        return entity;
      },
    );
    return this.toView(required, updated);
  }

  async deleteCustom(
    actor: ReferenceDataActor,
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const required = requireActor(actor);
    await this.authorizer.assertCanWriteCustom(required);
    if (required.kind !== 'user') {
      throw new ReferenceDataReadOnlyError();
    }
    const current = await requireVisibleEntity(
      this.authorizer,
      required,
      await this.entities.findById(id),
      id,
      'write',
    );
    if (current.householdId === null) {
      throw new ReferenceDataReadOnlyError();
    }
    await withReferenceTransaction(this.prisma, tx, async (client) => {
      await this.entities.update(
        id,
        {
          deletedAt: new Date(),
          updatedBy: { connect: { id: required.userId } },
        },
        client,
      );
      await this.audit.record(
        {
          actor: userActor(required.userId),
          action: 'DELETED',
          resourceType: REFERENCE_ENTITY_RESOURCE,
          resourceId: id,
          moduleId: 'core',
          householdId: required.householdId,
        },
        client,
      );
    });
  }

  async toView(
    actor: ReferenceDataActor,
    entity: ReferenceEntity,
  ): Promise<ReferenceEntityView> {
    return {
      id: entity.id,
      entityKind: entity.entityKind,
      domain: entity.domain,
      householdId: entity.householdId,
      canonicalName: entity.canonicalName,
      scientificName: entity.scientificName,
      description: entity.description,
      provenance: await this.provenance.forEntity(actor, entity.id),
    };
  }
}

export function auditActor(actor: ReferenceDataActor) {
  if (actor.kind === 'system') {
    return systemActor(actor.process, actorUserId(actor));
  }
  return userActor(actor.userId);
}
