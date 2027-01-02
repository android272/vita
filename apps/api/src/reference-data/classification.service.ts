import { Injectable } from '@nestjs/common';
import type {
  ClassificationScheme,
  ClassificationTerm,
  EntityClassification,
  Prisma,
} from '../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  requireActor,
  type ReferenceDataActor,
} from './reference-data.actor.js';
import { ReferenceDataAuthorizer } from './reference-data.authorizer.js';
import { ClassificationRepository } from './classification.repository.js';
import { withReferenceTransaction } from './reference-data.db.js';
import {
  ReferenceDataNotFoundError,
  ReferenceDataValidationError,
} from './reference-data.errors.js';
import {
  emptyToNull,
  ReferenceDataRegistry,
  requireText,
  requireToken,
} from './reference-data.registry.js';
import { wouldCreateClassificationCycle } from './reference-data.validation.js';
import { requireSourceLocalKey } from './reference-data.validation.js';
import { ReferenceEntityRepository } from './reference-entity.repository.js';
import { auditActor } from './reference-entity.service.js';
import { requireVisibleEntity } from './reference-visibility.js';

@Injectable()
export class ClassificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly classifications: ClassificationRepository,
    private readonly entities: ReferenceEntityRepository,
    private readonly registry: ReferenceDataRegistry,
    private readonly authorizer: ReferenceDataAuthorizer,
    private readonly audit: AuditService,
  ) {}

  async createScheme(
    actor: ReferenceDataActor,
    input: {
      code: string;
      domain: string;
      name: string;
      description?: string | null;
      isHierarchical?: boolean;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<ClassificationScheme> {
    const required = requireActor(actor);
    await this.authorizer.assertCanAdminister(required);
    const domain = this.registry.requireDomain(input.domain);
    return withReferenceTransaction(this.prisma, tx, async (client) => {
      const scheme = await this.classifications.createScheme(
        {
          code: requireToken(input.code, 'Classification scheme'),
          domain,
          name: requireText(input.name, 'Classification scheme name'),
          description: emptyToNull(input.description),
          isHierarchical: input.isHierarchical === true,
        },
        client,
      );
      await this.audit.record(
        {
          actor: auditActor(required),
          action: 'ADMIN_ACTION',
          resourceType: 'classification_scheme',
          resourceId: scheme.id,
          moduleId: 'core',
          context: required.kind === 'system' ? 'AUTOMATED' : 'ADMIN',
          metadata: { adminAction: 'create_scheme' },
        },
        client,
      );
      return scheme;
    });
  }

  async createTerm(
    actor: ReferenceDataActor,
    input: {
      schemeCode: string;
      code: string;
      name: string;
      parentTermCode?: string | null;
      description?: string | null;
      sortOrder?: number;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<ClassificationTerm> {
    const required = requireActor(actor);
    await this.authorizer.assertCanAdminister(required);
    return withReferenceTransaction(this.prisma, tx, async (client) => {
      const scheme = await this.requireScheme(input.schemeCode, client);
      const parent = await this.resolveParent(
        scheme,
        input.parentTermCode ?? null,
        client,
      );
      const term = await this.classifications.createTerm(
        {
          scheme: { connect: { id: scheme.id } },
          code: requireToken(input.code, 'Classification term'),
          name: requireText(input.name, 'Classification term name'),
          description: emptyToNull(input.description),
          sortOrder: input.sortOrder ?? 0,
          ...(parent === null
            ? {}
            : { parent: { connect: { id: parent.id } } }),
        },
        client,
      );
      if (
        wouldCreateClassificationCycle(term.id, parent?.id ?? null, (id) => {
          return parent?.id === id ? (parent.parentTermId ?? null) : null;
        })
      ) {
        throw new ReferenceDataValidationError(
          'Classification parent would create a cycle.',
        );
      }
      await this.assertNoCycle(term.id, parent?.id ?? null, client);
      await this.audit.record(
        {
          actor: auditActor(required),
          action: 'ADMIN_ACTION',
          resourceType: 'classification_term',
          resourceId: term.id,
          moduleId: 'core',
          context: required.kind === 'system' ? 'AUTOMATED' : 'ADMIN',
          metadata: { adminAction: 'create_term' },
        },
        client,
      );
      return term;
    });
  }

  async classify(
    actor: ReferenceDataActor,
    input: {
      entityId: string;
      schemeCode: string;
      termCode: string;
      sourceRecordId?: string | null;
      sourceLocalKey?: string | null;
      notes?: string | null;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<EntityClassification> {
    const required = requireActor(actor);
    const sourceRecordId = input.sourceRecordId ?? null;
    if (sourceRecordId === null) {
      await this.authorizer.assertCanWriteCustom(required);
    } else {
      await this.authorizer.assertCanAdminister(required);
    }
    return withReferenceTransaction(this.prisma, tx, async (client) => {
      const entity = await requireVisibleEntity(
        this.authorizer,
        required,
        await this.entities.findById(input.entityId, client),
        input.entityId,
        sourceRecordId === null ? 'write' : 'read',
      );
      if (sourceRecordId === null && entity.householdId === null) {
        throw new ReferenceDataValidationError(
          'Imported entities are classified through a source record.',
        );
      }
      const scheme = await this.requireScheme(input.schemeCode, client);
      if (scheme.domain !== entity.domain) {
        throw new ReferenceDataValidationError(
          'Classification scheme domain must match the entity domain.',
        );
      }
      const term = await this.classifications.findTerm(
        scheme.id,
        requireToken(input.termCode, 'Classification term'),
        client,
      );
      if (term === null) {
        throw new ReferenceDataNotFoundError(input.termCode);
      }
      const sourceLocalKey = requireSourceLocalKey(
        sourceRecordId,
        input.sourceLocalKey,
      );
      if (sourceRecordId !== null && sourceLocalKey !== null) {
        const existing = await client.entityClassification.findFirst({
          where: { sourceRecordId, sourceLocalKey },
        });
        if (existing !== null) {
          return client.entityClassification.update({
            where: { id: existing.id },
            data: {
              entityId: entity.id,
              termId: term.id,
              notes: emptyToNull(input.notes),
            },
          });
        }
      }
      const created = await client.entityClassification.create({
        data: {
          entityId: entity.id,
          termId: term.id,
          sourceRecordId,
          sourceLocalKey,
          notes: emptyToNull(input.notes),
        },
      });
      if (sourceRecordId === null) {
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
      }
      return created;
    });
  }

  async listForEntity(
    actor: ReferenceDataActor,
    entityId: string,
  ): Promise<EntityClassification[]> {
    const required = requireActor(actor);
    await this.authorizer.assertCanRead(required);
    await requireVisibleEntity(
      this.authorizer,
      required,
      await this.entities.findById(entityId),
      entityId,
    );
    return this.classifications.listForEntity(entityId);
  }

  private async requireScheme(
    code: string,
    db: Prisma.TransactionClient,
  ): Promise<ClassificationScheme> {
    const scheme = await this.classifications.findSchemeByCode(code, db);
    if (scheme === null) {
      throw new ReferenceDataNotFoundError(
        code,
        'Classification scheme was not found.',
      );
    }
    return scheme;
  }

  private async resolveParent(
    scheme: ClassificationScheme,
    parentTermCode: string | null,
    db: Prisma.TransactionClient,
  ): Promise<ClassificationTerm | null> {
    if (parentTermCode === null || parentTermCode.trim() === '') {
      return null;
    }
    if (!scheme.isHierarchical) {
      throw new ReferenceDataValidationError(
        'A non-hierarchical scheme cannot have parent terms.',
      );
    }
    const parent = await this.classifications.findTerm(
      scheme.id,
      requireToken(parentTermCode, 'Parent term'),
      db,
    );
    if (parent === null) {
      throw new ReferenceDataValidationError(
        'Classification parent must belong to the same scheme.',
      );
    }
    return parent;
  }

  private async assertNoCycle(
    termId: string,
    parentTermId: string | null,
    db: Prisma.TransactionClient,
  ): Promise<void> {
    const parents = new Map<string, string | null>();
    const load = async (id: string): Promise<string | null> => {
      if (parents.has(id)) {
        return parents.get(id) ?? null;
      }
      const term = await this.classifications.findTermById(id, db);
      const parent = term?.parentTermId ?? null;
      parents.set(id, parent);
      return parent;
    };
    let current = parentTermId;
    const seen = new Set<string>([termId]);
    while (current !== null) {
      if (seen.has(current)) {
        throw new ReferenceDataValidationError(
          'Classification parent would create a cycle.',
        );
      }
      seen.add(current);
      current = await load(current);
    }
  }
}
