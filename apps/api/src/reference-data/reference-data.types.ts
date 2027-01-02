import type {
  Prisma,
  RedistributionPolicy,
} from '../generated/prisma/client.js';

export type ReferenceDb = Prisma.TransactionClient;

export const REDISTRIBUTION_POLICIES = [
  'public_domain',
  'attribution_required',
  'share_alike',
  'no_redistribution',
  'unknown',
] as const satisfies readonly RedistributionPolicy[];

export interface DataSourceDescriptor {
  code: string;
  domain: string;
  displayName: string;
  datasetUrl?: string | null;
  licenseName?: string | null;
  licenseUrl?: string | null;
  extraLicenseName?: string | null;
  extraLicenseUrl?: string | null;
  attributionText: string;
  redistributionPolicy: RedistributionPolicy;
  notes?: string | null;
  defaultPriority: number;
  metadata?: Prisma.InputJsonValue;
}

export interface LicenseSnapshot {
  licenseName: string | null;
  licenseUrl: string | null;
  extraLicenseName: string | null;
  extraLicenseUrl: string | null;
  attributionText: string;
  redistributionPolicy: RedistributionPolicy;
}

export interface ReferenceDomainRegistration {
  domain: string;
  entityKinds: readonly string[];
  identifierSchemes: readonly string[];
  relationshipTypes: readonly string[];
  claimTypes: readonly string[];
}

export interface ReferenceProvenance {
  sourceCode: string | null;
  sourceDisplayName: string | null;
  externalSourceId: string | null;
  dataset: string | null;
  datasetVersion: string | null;
  importId: string | null;
  transformationVersion: string | null;
  transformations: Prisma.JsonValue | null;
  attribution: string | null;
  licenseName: string | null;
  licenseUrl: string | null;
  extraLicenseName: string | null;
  extraLicenseUrl: string | null;
  redistributionPolicy: RedistributionPolicy | null;
}

export interface CustomEntityDraft {
  entityKind: string;
  domain: string;
  canonicalName: string;
  scientificName?: string | null;
  description?: string | null;
  metadata?: Prisma.InputJsonValue;
}

export interface CustomEntityUpdate {
  canonicalName?: string;
  scientificName?: string | null;
  description?: string | null;
  metadata?: Prisma.InputJsonValue | null;
}

export interface ImportedIdentifierDraft {
  sourceLocalKey: string;
  scheme: string;
  value: string;
}

export interface ImportedAliasDraft {
  sourceLocalKey: string;
  alias: string;
  aliasType: string;
  locale?: string | null;
}

export interface ImportedClassificationDraft {
  sourceLocalKey: string;
  schemeCode: string;
  termCode: string;
  notes?: string | null;
}

export interface ImportedRelationshipDraft {
  sourceLocalKey: string;
  toSourceRecordId: string;
  relationshipType: string;
  qualifier?: string | null;
  amountMin?: string | null;
  amountMax?: string | null;
  amountUnit?: string | null;
  notes?: string | null;
  metadata?: Prisma.InputJsonValue;
}

export interface ImportedClaimDraft {
  sourceLocalKey: string;
  claimType: string;
  subjectSourceRecordId?: string | null;
  severity?: string | null;
  population?: string | null;
  summary: string;
  detail?: string | null;
  evidenceLevel?: string | null;
  citationText?: string | null;
  metadata?: Prisma.InputJsonValue;
}

export interface ImportedEntityDraft {
  sourceRecordId: string;
  /** Attach this source record to an existing imported entity. */
  canonicalEntityId?: string;
  entityKind: string;
  domain: string;
  canonicalName: string;
  scientificName?: string | null;
  description?: string | null;
  sourceDataset?: string | null;
  rawName: string;
  rawPayloadHash?: string | null;
  transformations: readonly string[];
  metadata?: Prisma.InputJsonValue;
  identifiers?: readonly ImportedIdentifierDraft[];
  aliases?: readonly ImportedAliasDraft[];
  classifications?: readonly ImportedClassificationDraft[];
  relationships?: readonly ImportedRelationshipDraft[];
  claims?: readonly ImportedClaimDraft[];
}

export interface ImportedWriteBatch {
  sourceCode: string;
  importId?: string | null;
  datasetVersion: string;
  transformationVersion: string;
  entities: readonly ImportedEntityDraft[];
}

export interface ReferenceSearchParams {
  q: unknown;
  domain?: unknown;
  entityKind?: unknown;
  classificationScheme?: unknown;
  classificationTerm?: unknown;
  source?: unknown;
  limit?: unknown;
  offset?: unknown;
}

export interface ReferenceSearchPage {
  query: string;
  domain: string | null;
  entityKind: string | null;
  source: string | null;
  limit: number;
  offset: number;
  total: number;
  entities: ReferenceEntityView[];
}

export interface ReferenceEntityView {
  id: string;
  entityKind: string;
  domain: string;
  householdId: string | null;
  canonicalName: string;
  scientificName: string | null;
  description: string | null;
  provenance: ReferenceProvenance[];
}

export function licenseSnapshotFrom(
  source: Pick<
    DataSourceDescriptor,
    | 'licenseName'
    | 'licenseUrl'
    | 'extraLicenseName'
    | 'extraLicenseUrl'
    | 'attributionText'
    | 'redistributionPolicy'
  >,
): LicenseSnapshot {
  return {
    licenseName: source.licenseName ?? null,
    licenseUrl: source.licenseUrl ?? null,
    extraLicenseName: source.extraLicenseName ?? null,
    extraLicenseUrl: source.extraLicenseUrl ?? null,
    attributionText: source.attributionText,
    redistributionPolicy: source.redistributionPolicy,
  };
}
