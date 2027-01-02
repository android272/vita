import { Injectable } from '@nestjs/common';
import type {
  DataSource,
  ReferenceImport,
  SourceRecord,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ReferenceDataActor } from './reference-data.actor.js';
import { requireActor } from './reference-data.actor.js';
import { ReferenceDataAuthorizer } from './reference-data.authorizer.js';
import type { ReferenceStore } from './reference-data.db.js';
import { ReferenceEntityRepository } from './reference-entity.repository.js';
import { ReferenceDataNotFoundError } from './reference-data.errors.js';
import type {
  LicenseSnapshot,
  ReferenceProvenance,
} from './reference-data.types.js';
import { requireVisibleEntity } from './reference-visibility.js';
import { SourceRecordRepository } from './source-record.repository.js';

@Injectable()
export class ProvenanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entities: ReferenceEntityRepository,
    private readonly sourceRecords: SourceRecordRepository,
    private readonly authorizer: ReferenceDataAuthorizer,
  ) {}

  async forEntity(
    actor: ReferenceDataActor,
    entityId: string,
  ): Promise<ReferenceProvenance[]> {
    const required = requireActor(actor);
    await this.authorizer.assertCanRead(required);
    const entity = await requireVisibleEntity(
      this.authorizer,
      required,
      await this.entities.findById(entityId),
      entityId,
    );
    const records = await this.sourceRecords.listForEntity(entity.id);
    if (records.length === 0) {
      return [customProvenance(entity.householdId)];
    }
    const provenance: ReferenceProvenance[] = [];
    for (const record of records) {
      provenance.push(await this.fromSourceRecord(record, this.prisma));
    }
    return provenance;
  }

  async forSourceRecordId(
    sourceRecordId: string | null,
    db: ReferenceStore = this.prisma,
  ): Promise<ReferenceProvenance> {
    if (sourceRecordId === null) {
      return customProvenance(null);
    }
    const record = await db.sourceRecord.findUnique({
      where: { id: sourceRecordId },
    });
    if (record === null) {
      throw new ReferenceDataNotFoundError(sourceRecordId);
    }
    return this.fromSourceRecord(record, db);
  }

  async fromSourceRecord(
    record: SourceRecord,
    db: ReferenceStore = this.prisma,
  ): Promise<ReferenceProvenance> {
    const source = await db.dataSource.findUnique({
      where: { code: record.sourceCode },
    });
    const imported =
      record.importId === null
        ? null
        : await db.referenceImport.findUnique({
            where: { id: record.importId },
          });
    return provenanceFrom(record, source, imported);
  }
}

export function provenanceFrom(
  record: SourceRecord,
  source: DataSource | null,
  imported: ReferenceImport | null,
): ReferenceProvenance {
  const snapshot = readLicenseSnapshot(imported?.licenseSnapshot);
  return {
    sourceCode: record.sourceCode,
    sourceDisplayName: source?.displayName ?? null,
    externalSourceId: record.sourceRecordId,
    dataset: record.sourceDataset,
    datasetVersion: record.datasetVersion,
    importId: record.importId,
    transformationVersion: record.transformationVersion,
    transformations: record.transformations,
    attribution: snapshot?.attributionText ?? source?.attributionText ?? null,
    licenseName: snapshot?.licenseName ?? source?.licenseName ?? null,
    licenseUrl: snapshot?.licenseUrl ?? source?.licenseUrl ?? null,
    extraLicenseName:
      snapshot?.extraLicenseName ?? source?.extraLicenseName ?? null,
    extraLicenseUrl:
      snapshot?.extraLicenseUrl ?? source?.extraLicenseUrl ?? null,
    redistributionPolicy:
      snapshot?.redistributionPolicy ?? source?.redistributionPolicy ?? null,
  };
}

function customProvenance(householdId: string | null): ReferenceProvenance {
  return {
    sourceCode: householdId === null ? 'VITA' : 'USER',
    sourceDisplayName:
      householdId === null ? 'Vita reference data' : 'Household custom items',
    externalSourceId: null,
    dataset: null,
    datasetVersion: null,
    importId: null,
    transformationVersion: null,
    transformations: null,
    attribution:
      householdId === null ? 'Vita reference data' : 'Household custom items',
    licenseName: null,
    licenseUrl: null,
    extraLicenseName: null,
    extraLicenseUrl: null,
    redistributionPolicy:
      householdId === null ? 'unknown' : 'no_redistribution',
  };
}

function readLicenseSnapshot(value: unknown): LicenseSnapshot | null {
  if (value === null || value === undefined || typeof value !== 'object') {
    return null;
  }
  const snapshot = value as Partial<LicenseSnapshot>;
  if (typeof snapshot.attributionText !== 'string') {
    return null;
  }
  if (typeof snapshot.redistributionPolicy !== 'string') {
    return null;
  }
  return {
    licenseName: snapshot.licenseName ?? null,
    licenseUrl: snapshot.licenseUrl ?? null,
    extraLicenseName: snapshot.extraLicenseName ?? null,
    extraLicenseUrl: snapshot.extraLicenseUrl ?? null,
    attributionText: snapshot.attributionText,
    redistributionPolicy: snapshot.redistributionPolicy,
  };
}
