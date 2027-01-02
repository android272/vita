import { Injectable } from '@nestjs/common';
import {
  ReferenceDataValidationError,
  UnregisteredReferenceValueError,
} from './reference-data.errors.js';
import type {
  DataSourceDescriptor,
  ReferenceDomainRegistration,
} from './reference-data.types.js';
import { REDISTRIBUTION_POLICIES } from './reference-data.types.js';

interface RegisteredDomain {
  entityKinds: Set<string>;
  identifierSchemes: Set<string>;
  relationshipTypes: Set<string>;
  claimTypes: Set<string>;
}

/**
 * In-code catalog of domains, kinds, and source descriptors.
 * A new kind or source is registered here; it does not need a database enum.
 */
@Injectable()
export class ReferenceDataRegistry {
  private readonly domains = new Map<string, RegisteredDomain>();
  private readonly descriptors = new Map<string, DataSourceDescriptor>();

  registerDomain(registration: ReferenceDomainRegistration): void {
    const domain = requireToken(registration.domain, 'Domain');
    const current = this.domains.get(domain) ?? emptyDomain();
    addAll(current.entityKinds, registration.entityKinds, 'Entity kind');
    addAll(
      current.identifierSchemes,
      registration.identifierSchemes,
      'Identifier scheme',
    );
    addAll(
      current.relationshipTypes,
      registration.relationshipTypes,
      'Relationship type',
    );
    addAll(current.claimTypes, registration.claimTypes, 'Claim type');
    this.domains.set(domain, current);
  }

  registerDescriptor(descriptor: DataSourceDescriptor): void {
    const normalized = normalizeDescriptor(descriptor);
    this.descriptors.set(normalized.code, normalized);
  }

  descriptorsToSync(): DataSourceDescriptor[] {
    return [...this.descriptors.values()];
  }

  descriptor(code: string): DataSourceDescriptor | undefined {
    return this.descriptors.get(code);
  }

  requireDomain(domain: string): string {
    const normalized = requireToken(domain, 'Domain');
    if (!this.domains.has(normalized)) {
      throw new UnregisteredReferenceValueError(
        'Domain',
        normalized,
        normalized,
      );
    }
    return normalized;
  }

  requireEntityKind(domain: string, entityKind: string): string {
    return this.requireRegistered(
      domain,
      entityKind,
      'Entity kind',
      (entry) => entry.entityKinds,
    );
  }

  requireIdentifierScheme(domain: string, scheme: string): string {
    return this.requireRegistered(
      domain,
      scheme,
      'Identifier scheme',
      (entry) => entry.identifierSchemes,
    );
  }

  requireRelationshipType(domain: string, relationshipType: string): string {
    return this.requireRegistered(
      domain,
      relationshipType,
      'Relationship type',
      (entry) => entry.relationshipTypes,
    );
  }

  requireClaimType(domain: string, claimType: string): string {
    return this.requireRegistered(
      domain,
      claimType,
      'Claim type',
      (entry) => entry.claimTypes,
    );
  }

  private requireRegistered(
    domain: string,
    value: string,
    kind: string,
    select: (entry: RegisteredDomain) => Set<string>,
  ): string {
    const registeredDomain = this.requireDomain(domain);
    const normalized = requireToken(value, kind);
    const entry = this.domains.get(registeredDomain);
    if (entry === undefined || !select(entry).has(normalized)) {
      throw new UnregisteredReferenceValueError(
        kind,
        normalized,
        registeredDomain,
      );
    }
    return normalized;
  }
}

export function normalizeDescriptor(
  descriptor: DataSourceDescriptor,
): DataSourceDescriptor {
  const code = requireToken(descriptor.code, 'Data source code');
  const domain = requireToken(descriptor.domain, 'Domain');
  const displayName = requireText(descriptor.displayName, 'Display name');
  const attributionText = requireText(
    descriptor.attributionText,
    'Attribution',
  );
  if (
    !(REDISTRIBUTION_POLICIES as readonly string[]).includes(
      descriptor.redistributionPolicy,
    )
  ) {
    throw new ReferenceDataValidationError(
      `Redistribution policy "${descriptor.redistributionPolicy}" is not valid.`,
    );
  }
  if (
    !Number.isInteger(descriptor.defaultPriority) ||
    descriptor.defaultPriority < 0
  ) {
    throw new ReferenceDataValidationError(
      'Default priority must be a non-negative integer.',
    );
  }
  return {
    code,
    domain,
    displayName,
    datasetUrl: emptyToNull(descriptor.datasetUrl),
    licenseName: emptyToNull(descriptor.licenseName),
    licenseUrl: emptyToNull(descriptor.licenseUrl),
    extraLicenseName: emptyToNull(descriptor.extraLicenseName),
    extraLicenseUrl: emptyToNull(descriptor.extraLicenseUrl),
    attributionText,
    redistributionPolicy: descriptor.redistributionPolicy,
    notes: emptyToNull(descriptor.notes),
    defaultPriority: descriptor.defaultPriority,
    ...(descriptor.metadata === undefined
      ? {}
      : { metadata: descriptor.metadata }),
  };
}

export function requireToken(value: string, label: string): string {
  const trimmed = value.trim();
  if (trimmed === '') {
    throw new ReferenceDataValidationError(`${label} is required.`);
  }
  return trimmed;
}

export function requireText(value: string, label: string): string {
  const trimmed = value.trim();
  if (trimmed === '') {
    throw new ReferenceDataValidationError(`${label} is required.`);
  }
  return trimmed;
}

export function emptyToNull(value: string | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function emptyDomain(): RegisteredDomain {
  return {
    entityKinds: new Set(),
    identifierSchemes: new Set(),
    relationshipTypes: new Set(),
    claimTypes: new Set(),
  };
}

function addAll(
  target: Set<string>,
  values: readonly string[],
  label: string,
): void {
  for (const value of values) {
    target.add(requireToken(value, label));
  }
}
