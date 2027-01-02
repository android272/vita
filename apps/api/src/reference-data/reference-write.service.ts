import { Injectable } from '@nestjs/common';
import type {
  Prisma,
  ReferenceEntity,
  SourceRecord,
} from '../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  requireActor,
  type ReferenceDataActor,
} from './reference-data.actor.js';
import { ReferenceDataAuthorizer } from './reference-data.authorizer.js';
import { ClassificationRepository } from './classification.repository.js';
import { DataSourceRepository } from './data-source.repository.js';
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
import type {
  ImportedClaimDraft,
  ImportedEntityDraft,
  ImportedRelationshipDraft,
  ImportedWriteBatch,
} from './reference-data.types.js';
import {
  optionalPayloadHash,
  parseAmountRange,
  requireSourceLocalKey,
} from './reference-data.validation.js';
import { ReferenceEntityRepository } from './reference-entity.repository.js';
import { auditActor } from './reference-entity.service.js';
import { SourceRecordRepository } from './source-record.repository.js';

export interface ImportedWriteResult {
  sourceCode: string;
  entityIds: string[];
  sourceRecordIds: string[];
}

@Injectable()
export class ReferenceWriteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sources: DataSourceRepository,
    private readonly entities: ReferenceEntityRepository,
    private readonly records: SourceRecordRepository,
    private readonly classifications: ClassificationRepository,
    private readonly registry: ReferenceDataRegistry,
    private readonly authorizer: ReferenceDataAuthorizer,
    private readonly audit: AuditService,
  ) {}

  async upsertImportedBatch(
    actor: ReferenceDataActor,
    batch: ImportedWriteBatch,
    tx?: Prisma.TransactionClient,
  ): Promise<ImportedWriteResult> {
    const required = requireActor(actor);
    await this.authorizer.assertCanAdminister(required);
    const sourceCode = requireToken(batch.sourceCode, 'Source code');
    const datasetVersion = requireText(batch.datasetVersion, 'Dataset version');
    const transformationVersion = requireText(
      batch.transformationVersion,
      'Transformation version',
    );
    return withReferenceTransaction(this.prisma, tx, async (client) => {
      const source = await this.sources.findByCode(sourceCode, client);
      if (source === null) {
        throw new ReferenceDataNotFoundError(
          sourceCode,
          'Data source was not found.',
        );
      }
      if (batch.importId) {
        const imported = await client.referenceImport.findUnique({
          where: { id: batch.importId },
        });
        if (imported === null) {
          throw new ReferenceDataNotFoundError(batch.importId);
        }
      }

      const written: { entity: ReferenceEntity; record: SourceRecord }[] = [];
      for (const draft of batch.entities) {
        written.push(
          await this.upsertEntity(
            client,
            sourceCode,
            datasetVersion,
            transformationVersion,
            batch.importId ?? null,
            draft,
          ),
        );
      }

      const bySourceRecordId = new Map(
        written.map((row) => [row.record.sourceRecordId, row]),
      );
      for (const draft of batch.entities) {
        const current = bySourceRecordId.get(draft.sourceRecordId);
        if (current === undefined) {
          continue;
        }
        await this.replaceAssociations(
          client,
          current.entity,
          current.record,
          batch.importId ?? null,
          draft,
          bySourceRecordId,
        );
      }

      await this.audit.record(
        {
          actor: auditActor(required),
          action: 'ADMIN_ACTION',
          resourceType: 'reference_import',
          resourceId: batch.importId ?? null,
          moduleId: 'core',
          context: required.kind === 'system' ? 'AUTOMATED' : 'ADMIN',
          metadata: { adminAction: 'upsert_imported_batch' },
        },
        client,
      );

      return {
        sourceCode,
        entityIds: written.map((row) => row.entity.id),
        sourceRecordIds: written.map((row) => row.record.id),
      };
    });
  }

  async removeSourceDetails(
    actor: ReferenceDataActor,
    sourceCode: string,
    sourceRecordId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const required = requireActor(actor);
    await this.authorizer.assertCanAdminister(required);
    await withReferenceTransaction(this.prisma, tx, async (client) => {
      const record = await this.records.findBySourceKey(
        sourceCode,
        sourceRecordId,
        client,
      );
      if (record === null) {
        throw new ReferenceDataNotFoundError(
          `${sourceCode}:${sourceRecordId}`,
          'Source record was not found.',
        );
      }
      await client.entityClaim.deleteMany({
        where: { sourceRecordId: record.id },
      });
      await client.entityRelationship.deleteMany({
        where: { sourceRecordId: record.id },
      });
      await client.entityClassification.deleteMany({
        where: { sourceRecordId: record.id },
      });
      await client.entityAlias.deleteMany({
        where: { sourceRecordId: record.id },
      });
      await client.entityIdentifier.deleteMany({
        where: { sourceRecordId: record.id },
      });
      await this.audit.record(
        {
          actor: auditActor(required),
          action: 'ADMIN_ACTION',
          resourceType: 'source_record',
          resourceId: record.id,
          moduleId: 'core',
          context: required.kind === 'system' ? 'AUTOMATED' : 'ADMIN',
          metadata: { adminAction: 'remove_source_details' },
        },
        client,
      );
    });
  }

  private async upsertEntity(
    client: Prisma.TransactionClient,
    sourceCode: string,
    datasetVersion: string,
    transformationVersion: string,
    importId: string | null,
    draft: ImportedEntityDraft,
  ): Promise<{ entity: ReferenceEntity; record: SourceRecord }> {
    const sourceRecordId = requireToken(
      draft.sourceRecordId,
      'Source record id',
    );
    const domain = this.registry.requireDomain(draft.domain);
    const entityKind = this.registry.requireEntityKind(
      domain,
      draft.entityKind,
    );
    const canonicalName = requireText(draft.canonicalName, 'Canonical name');
    const rawName = requireText(draft.rawName, 'Raw name');
    const existing = await this.records.findBySourceKey(
      sourceCode,
      sourceRecordId,
      client,
    );

    const attachId = draft.canonicalEntityId ?? existing?.canonicalEntityId;
    let entity: ReferenceEntity;
    if (attachId) {
      const current = await this.entities.findById(attachId, client);
      if (current === null) {
        throw new ReferenceDataNotFoundError(attachId);
      }
      if (current.householdId !== null) {
        throw new ReferenceDataValidationError(
          'An import cannot overwrite a custom household item.',
        );
      }
      const otherSources = await client.sourceRecord.count({
        where: {
          canonicalEntityId: current.id,
          ...(existing === null ? {} : { NOT: { id: existing.id } }),
        },
      });
      entity =
        otherSources === 0
          ? await this.entities.update(
              current.id,
              {
                entityKind,
                domain,
                canonicalName,
                scientificName: emptyToNull(draft.scientificName),
                description: emptyToNull(draft.description),
                ...(draft.metadata === undefined
                  ? {}
                  : { metadata: draft.metadata }),
              },
              client,
            )
          : current;
    } else {
      entity = await this.entities.create(
        {
          entityKind,
          domain,
          canonicalName,
          scientificName: emptyToNull(draft.scientificName),
          description: emptyToNull(draft.description),
          ...(draft.metadata === undefined ? {} : { metadata: draft.metadata }),
        },
        client,
      );
    }

    const recordData = {
      sourceDataset: emptyToNull(draft.sourceDataset),
      entityKind,
      canonicalEntityId: entity.id,
      importId,
      datasetVersion,
      rawName,
      rawPayloadHash: optionalPayloadHash(draft.rawPayloadHash),
      transformationVersion,
      transformations: [...draft.transformations],
      importedAt: new Date(),
    };

    const record =
      existing === null
        ? await this.records.create(
            {
              source: { connect: { code: sourceCode } },
              sourceRecordId,
              canonicalEntity: { connect: { id: entity.id } },
              ...(importId === null
                ? {}
                : { import: { connect: { id: importId } } }),
              sourceDataset: recordData.sourceDataset,
              entityKind,
              datasetVersion,
              rawName,
              rawPayloadHash: recordData.rawPayloadHash,
              transformationVersion,
              transformations: recordData.transformations,
              importedAt: recordData.importedAt,
            },
            client,
          )
        : await this.records.update(
            existing.id,
            {
              sourceDataset: recordData.sourceDataset,
              entityKind,
              canonicalEntity: { connect: { id: entity.id } },
              ...(importId === null
                ? { import: { disconnect: true } }
                : { import: { connect: { id: importId } } }),
              datasetVersion,
              rawName,
              rawPayloadHash: recordData.rawPayloadHash,
              transformationVersion,
              transformations: recordData.transformations,
              importedAt: recordData.importedAt,
            },
            client,
          );

    return { entity, record };
  }

  private async replaceAssociations(
    client: Prisma.TransactionClient,
    entity: ReferenceEntity,
    record: SourceRecord,
    importId: string | null,
    draft: ImportedEntityDraft,
    batchIndex: Map<string, { entity: ReferenceEntity; record: SourceRecord }>,
  ): Promise<void> {
    await this.replaceIdentifiers(client, entity, record, draft);
    await this.replaceAliases(client, entity, record, draft);
    await this.replaceClassifications(client, entity, record, draft);
    await this.replaceRelationships(
      client,
      entity,
      record,
      importId,
      draft.relationships ?? [],
      batchIndex,
    );
    await this.replaceClaims(
      client,
      entity,
      record,
      importId,
      draft.claims ?? [],
      batchIndex,
    );
  }

  private async replaceIdentifiers(
    client: Prisma.TransactionClient,
    entity: ReferenceEntity,
    record: SourceRecord,
    draft: ImportedEntityDraft,
  ): Promise<void> {
    const keys: string[] = [];
    for (const identifier of draft.identifiers ?? []) {
      const sourceLocalKey = requireSourceLocalKey(
        record.id,
        identifier.sourceLocalKey,
      );
      if (sourceLocalKey === null) {
        continue;
      }
      keys.push(sourceLocalKey);
      const scheme = this.registry.requireIdentifierScheme(
        entity.domain,
        identifier.scheme,
      );
      const value = requireText(identifier.value, 'Identifier value');
      const existing = await client.entityIdentifier.findFirst({
        where: { sourceRecordId: record.id, sourceLocalKey },
      });
      if (existing === null) {
        await client.entityIdentifier.create({
          data: {
            entityId: entity.id,
            scheme,
            value,
            sourceRecordId: record.id,
            sourceLocalKey,
          },
        });
      } else {
        await client.entityIdentifier.update({
          where: { id: existing.id },
          data: { entityId: entity.id, scheme, value },
        });
      }
    }
    await client.entityIdentifier.deleteMany({
      where: {
        sourceRecordId: record.id,
        ...(keys.length === 0 ? {} : { sourceLocalKey: { notIn: keys } }),
      },
    });
  }

  private async replaceAliases(
    client: Prisma.TransactionClient,
    entity: ReferenceEntity,
    record: SourceRecord,
    draft: ImportedEntityDraft,
  ): Promise<void> {
    const keys: string[] = [];
    for (const alias of draft.aliases ?? []) {
      const sourceLocalKey = requireSourceLocalKey(
        record.id,
        alias.sourceLocalKey,
      );
      if (sourceLocalKey === null) {
        continue;
      }
      keys.push(sourceLocalKey);
      const existing = await client.entityAlias.findFirst({
        where: { sourceRecordId: record.id, sourceLocalKey },
      });
      const data = {
        entityId: entity.id,
        alias: requireText(alias.alias, 'Alias'),
        aliasType: requireToken(alias.aliasType, 'Alias type'),
        locale: emptyToNull(alias.locale),
      };
      if (existing === null) {
        await client.entityAlias.create({
          data: {
            ...data,
            sourceRecordId: record.id,
            sourceLocalKey,
          },
        });
      } else {
        await client.entityAlias.update({
          where: { id: existing.id },
          data,
        });
      }
    }
    await client.entityAlias.deleteMany({
      where: {
        sourceRecordId: record.id,
        ...(keys.length === 0 ? {} : { sourceLocalKey: { notIn: keys } }),
      },
    });
  }

  private async replaceClassifications(
    client: Prisma.TransactionClient,
    entity: ReferenceEntity,
    record: SourceRecord,
    draft: ImportedEntityDraft,
  ): Promise<void> {
    const keys: string[] = [];
    for (const classification of draft.classifications ?? []) {
      const sourceLocalKey = requireSourceLocalKey(
        record.id,
        classification.sourceLocalKey,
      );
      if (sourceLocalKey === null) {
        continue;
      }
      keys.push(sourceLocalKey);
      const scheme = await this.classifications.findSchemeByCode(
        classification.schemeCode,
        client,
      );
      if (scheme === null) {
        throw new ReferenceDataNotFoundError(classification.schemeCode);
      }
      const term = await this.classifications.findTerm(
        scheme.id,
        classification.termCode,
        client,
      );
      if (term === null) {
        throw new ReferenceDataNotFoundError(classification.termCode);
      }
      const existing = await client.entityClassification.findFirst({
        where: { sourceRecordId: record.id, sourceLocalKey },
      });
      if (existing === null) {
        await client.entityClassification.create({
          data: {
            entityId: entity.id,
            termId: term.id,
            sourceRecordId: record.id,
            sourceLocalKey,
            notes: emptyToNull(classification.notes),
          },
        });
      } else {
        await client.entityClassification.update({
          where: { id: existing.id },
          data: {
            entityId: entity.id,
            termId: term.id,
            notes: emptyToNull(classification.notes),
          },
        });
      }
    }
    await client.entityClassification.deleteMany({
      where: {
        sourceRecordId: record.id,
        ...(keys.length === 0 ? {} : { sourceLocalKey: { notIn: keys } }),
      },
    });
  }

  private async replaceRelationships(
    client: Prisma.TransactionClient,
    entity: ReferenceEntity,
    record: SourceRecord,
    importId: string | null,
    drafts: readonly ImportedRelationshipDraft[],
    batchIndex: Map<string, { entity: ReferenceEntity; record: SourceRecord }>,
  ): Promise<void> {
    const keys: string[] = [];
    for (const relationship of drafts) {
      const sourceLocalKey = requireSourceLocalKey(
        record.id,
        relationship.sourceLocalKey,
      );
      if (sourceLocalKey === null) {
        continue;
      }
      keys.push(sourceLocalKey);
      const target = await this.resolveTarget(
        client,
        record.sourceCode,
        relationship.toSourceRecordId,
        batchIndex,
      );
      if (target.householdId !== null) {
        throw new ReferenceDataValidationError(
          'An import cannot relate to a custom household item.',
        );
      }
      if (target.id === entity.id) {
        throw new ReferenceDataValidationError(
          'A relationship cannot point at the same entity.',
        );
      }
      const amounts = parseAmountRange(relationship);
      const relationshipType = this.registry.requireRelationshipType(
        entity.domain,
        relationship.relationshipType,
      );
      const existing = await client.entityRelationship.findFirst({
        where: { sourceRecordId: record.id, sourceLocalKey },
      });
      const data = {
        fromEntityId: entity.id,
        toEntityId: target.id,
        relationshipType,
        qualifier: emptyToNull(relationship.qualifier),
        amountMin: amounts.amountMin,
        amountMax: amounts.amountMax,
        amountUnit: amounts.amountUnit,
        notes: emptyToNull(relationship.notes),
        importId,
        ...(relationship.metadata === undefined
          ? {}
          : { metadata: relationship.metadata }),
      };
      if (existing === null) {
        await client.entityRelationship.create({
          data: {
            ...data,
            sourceRecordId: record.id,
            sourceLocalKey,
          },
        });
      } else {
        await client.entityRelationship.update({
          where: { id: existing.id },
          data,
        });
      }
    }
    await client.entityRelationship.deleteMany({
      where: {
        sourceRecordId: record.id,
        ...(keys.length === 0 ? {} : { sourceLocalKey: { notIn: keys } }),
      },
    });
  }

  private async replaceClaims(
    client: Prisma.TransactionClient,
    entity: ReferenceEntity,
    record: SourceRecord,
    importId: string | null,
    drafts: readonly ImportedClaimDraft[],
    batchIndex: Map<string, { entity: ReferenceEntity; record: SourceRecord }>,
  ): Promise<void> {
    const keys: string[] = [];
    for (const claim of drafts) {
      const sourceLocalKey = requireSourceLocalKey(
        record.id,
        claim.sourceLocalKey,
      );
      if (sourceLocalKey === null) {
        continue;
      }
      keys.push(sourceLocalKey);
      let subjectEntityId: string | null = null;
      if (claim.subjectSourceRecordId) {
        const subject = await this.resolveTarget(
          client,
          record.sourceCode,
          claim.subjectSourceRecordId,
          batchIndex,
        );
        if (subject.householdId !== null) {
          throw new ReferenceDataValidationError(
            'An import cannot claim against a custom household item.',
          );
        }
        subjectEntityId = subject.id;
      }
      const existing = await client.entityClaim.findFirst({
        where: { sourceRecordId: record.id, sourceLocalKey },
      });
      const data = {
        entityId: entity.id,
        claimType: this.registry.requireClaimType(
          entity.domain,
          claim.claimType,
        ),
        subjectEntityId,
        severity: emptyToNull(claim.severity),
        population: emptyToNull(claim.population),
        summary: requireText(claim.summary, 'Claim summary'),
        detail: emptyToNull(claim.detail),
        evidenceLevel: emptyToNull(claim.evidenceLevel),
        citationText: emptyToNull(claim.citationText),
        importId,
        ...(claim.metadata === undefined ? {} : { metadata: claim.metadata }),
      };
      if (existing === null) {
        await client.entityClaim.create({
          data: {
            ...data,
            sourceRecordId: record.id,
            sourceLocalKey,
          },
        });
      } else {
        await client.entityClaim.update({
          where: { id: existing.id },
          data,
        });
      }
    }
    await client.entityClaim.deleteMany({
      where: {
        sourceRecordId: record.id,
        ...(keys.length === 0 ? {} : { sourceLocalKey: { notIn: keys } }),
      },
    });
  }

  private async resolveTarget(
    client: Prisma.TransactionClient,
    sourceCode: string,
    sourceRecordId: string,
    batchIndex: Map<string, { entity: ReferenceEntity; record: SourceRecord }>,
  ): Promise<ReferenceEntity> {
    const local = batchIndex.get(sourceRecordId);
    if (local !== undefined) {
      return local.entity;
    }
    const record = await this.records.findBySourceKey(
      sourceCode,
      sourceRecordId,
      client,
    );
    if (record?.canonicalEntityId) {
      const entity = await this.entities.findById(
        record.canonicalEntityId,
        client,
      );
      if (entity !== null) {
        return entity;
      }
    }
    throw new ReferenceDataNotFoundError(
      sourceRecordId,
      'Related source record was not found.',
    );
  }
}
