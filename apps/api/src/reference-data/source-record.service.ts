import { Injectable } from '@nestjs/common';
import type { SourceRecord } from '../generated/prisma/client.js';
import {
  requireActor,
  type ReferenceDataActor,
} from './reference-data.actor.js';
import { ReferenceDataAuthorizer } from './reference-data.authorizer.js';
import { ReferenceDataNotFoundError } from './reference-data.errors.js';
import { ReferenceEntityRepository } from './reference-entity.repository.js';
import { ProvenanceService } from './provenance.service.js';
import type { ReferenceProvenance } from './reference-data.types.js';
import { requireVisibleEntity } from './reference-visibility.js';
import { SourceRecordRepository } from './source-record.repository.js';

@Injectable()
export class SourceRecordService {
  constructor(
    private readonly records: SourceRecordRepository,
    private readonly entities: ReferenceEntityRepository,
    private readonly authorizer: ReferenceDataAuthorizer,
    private readonly provenance: ProvenanceService,
  ) {}

  async get(
    actor: ReferenceDataActor,
    sourceCode: string,
    sourceRecordId: string,
  ): Promise<{ record: SourceRecord; provenance: ReferenceProvenance }> {
    const required = requireActor(actor);
    await this.authorizer.assertCanRead(required);
    const record = await this.records.findBySourceKey(
      sourceCode,
      sourceRecordId,
    );
    if (record === null) {
      throw new ReferenceDataNotFoundError(
        `${sourceCode}:${sourceRecordId}`,
        'Source record was not found.',
      );
    }
    if (record.canonicalEntityId !== null) {
      await requireVisibleEntity(
        this.authorizer,
        required,
        await this.entities.findById(record.canonicalEntityId),
        record.canonicalEntityId,
      );
    }
    return {
      record,
      provenance: await this.provenance.fromSourceRecord(record),
    };
  }
}
