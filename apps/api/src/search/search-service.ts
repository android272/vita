import { Injectable, Optional } from '@nestjs/common';
import type {
  PermissionResource,
  RecordOwnership,
  RecordSensitivity,
} from '@vita/contracts';
import type { SearchHit, SearchResponse } from '@vita/types';
import { AuditService } from '../audit/audit.service.js';
import { userActor } from '../audit/audit-types.js';
import type { AuthorizationDecision } from '../authorization/authorization-decision.js';
import {
  AuthorizationService,
  type AuthorizationPrincipal,
} from '../authorization/authorization.service.js';
import { sameHouseholdId } from '../authorization/client-household.js';
import { bestScore } from '../platform/text-match.js';
import { isSensitive } from '../sensitivity/sensitivity-rule.js';
import { SearchQueryError } from './search-errors.js';
import { SearchRegistry } from './search-registry.service.js';
import type {
  SearchCandidate,
  SearchProviderRegistration,
} from './search-types.js';

const MAX_QUERY_LENGTH = 200;
const MAX_HITS = 50;

/**
 * Queries every authorized search provider and ranks the rows the caller
 * may open. Disabled modules are not queried. Forbidden rows are omitted
 * before ranking, so titles, snippets, and counts do not leak.
 */
@Injectable()
export class SearchService {
  constructor(
    private readonly registry: SearchRegistry,
    private readonly authorization: AuthorizationService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async search(
    principal: AuthorizationPrincipal,
    query: string,
    clientHouseholdId?: string,
  ): Promise<SearchResponse> {
    const trimmed = requireQuery(query);
    const hits: SearchHit[] = [];
    for (const provider of this.registry.list()) {
      const decision = await this.authorize(
        principal,
        provider,
        clientHouseholdId,
      );
      if (!decision.allowed) {
        continue;
      }
      const candidates = await provider.search({ principal, query: trimmed });
      if (!Array.isArray(candidates)) {
        throw new Error(
          `Search provider ${provider.contract.id} did not return a list.`,
        );
      }
      for (const candidate of candidates) {
        const row = readCandidate(provider.contract.id, candidate);
        if (!sameHouseholdId(row.householdId, principal.activeHouseholdId)) {
          continue;
        }
        if (needsRecordCheck(row)) {
          if (row.resource === undefined) {
            continue;
          }
          const rowDecision = await this.authorize(
            principal,
            provider,
            clientHouseholdId,
            row.resource,
            row.ownership,
            row.sensitivity,
          );
          if (!rowDecision.allowed) {
            continue;
          }
        }
        const score = bestScore(trimmed, searchableText(provider, row));
        if (score <= 0) {
          continue;
        }
        await this.recordSensitiveHit(principal, provider, row);
        hits.push({
          providerId: provider.contract.id,
          moduleId: provider.moduleId,
          recordType: provider.contract.recordType,
          id: row.id,
          title: row.title,
          snippet: row.snippet,
          score,
        });
      }
    }
    hits.sort((left, right) => {
      if (left.score !== right.score) {
        return right.score - left.score;
      }
      const title = left.title.localeCompare(right.title);
      if (title !== 0) {
        return title;
      }
      return left.id.localeCompare(right.id);
    });
    return { query: trimmed, hits: hits.slice(0, MAX_HITS) };
  }

  private authorize(
    principal: AuthorizationPrincipal,
    provider: SearchProviderRegistration,
    clientHouseholdId: string | undefined,
    resource?: PermissionResource,
    ownership?: RecordOwnership,
    sensitivity?: RecordSensitivity,
  ): Promise<AuthorizationDecision> {
    return this.authorization.authorizeSearch(principal, {
      moduleId: provider.moduleId,
      permission: provider.contract.permission,
      ...(resource === undefined ? {} : { resource }),
      ...(ownership === undefined ? {} : { ownership }),
      ...(sensitivity === undefined ? {} : { sensitivity }),
      ...(clientHouseholdId === undefined ? {} : { clientHouseholdId }),
    });
  }

  private async recordSensitiveHit(
    principal: AuthorizationPrincipal,
    provider: SearchProviderRegistration,
    row: ReadCandidate,
  ): Promise<void> {
    if (
      this.audit === undefined ||
      principal.userId === null ||
      !isSensitive(row.sensitivity)
    ) {
      return;
    }
    await this.audit.recordRead({
      actor: userActor(principal.userId),
      resourceType: provider.contract.recordType,
      resourceId: row.id,
      moduleId: provider.moduleId,
      householdId: principal.activeHouseholdId,
      ownerUserId: row.ownerUserId ?? null,
      sensitivity: 'SENSITIVE',
      readKind: 'sensitive',
    });
  }
}

function needsRecordCheck(row: ReadCandidate): boolean {
  return (
    row.resource !== undefined ||
    row.ownership !== undefined ||
    isSensitive(row.sensitivity)
  );
}

function requireQuery(query: string): string {
  if (typeof query !== 'string') {
    throw new SearchQueryError('Search query must be a string.');
  }
  const trimmed = query.trim();
  if (trimmed === '') {
    throw new SearchQueryError('Search query is required.');
  }
  if (trimmed.length > MAX_QUERY_LENGTH) {
    throw new SearchQueryError('Search query is too long.');
  }
  return trimmed;
}

interface ReadCandidate {
  id: string;
  title: string;
  snippet: string | null;
  householdId: string | null;
  resource?: PermissionResource;
  ownership?: RecordOwnership;
  sensitivity?: RecordSensitivity;
  ownerUserId?: string | null;
  fields: Record<string, string>;
}

function readCandidate(
  providerId: string,
  candidate: SearchCandidate,
): ReadCandidate {
  if (candidate === null || typeof candidate !== 'object') {
    throw new Error(
      `Search provider ${providerId} returned a row that is not a record.`,
    );
  }
  if (typeof candidate.id !== 'string' || candidate.id.trim() === '') {
    throw new Error(
      `Search provider ${providerId} returned a row without an id.`,
    );
  }
  if (typeof candidate.title !== 'string' || candidate.title.trim() === '') {
    throw new Error(
      `Search provider ${providerId} returned a row without a title.`,
    );
  }
  if (
    candidate.snippet !== undefined &&
    typeof candidate.snippet !== 'string'
  ) {
    throw new Error(
      `Search provider ${providerId} returned a snippet that is not a string.`,
    );
  }
  if (
    candidate.householdId !== null &&
    typeof candidate.householdId !== 'string'
  ) {
    throw new Error(
      `Search provider ${providerId} returned a household id that is not a string.`,
    );
  }
  if (candidate.resource !== undefined && !isResource(candidate.resource)) {
    throw new Error(
      `Search provider ${providerId} returned a resource that is not a type and id.`,
    );
  }
  const fields: Record<string, string> = {};
  if (candidate.fields !== undefined) {
    if (
      candidate.fields === null ||
      typeof candidate.fields !== 'object' ||
      Array.isArray(candidate.fields)
    ) {
      throw new Error(
        `Search provider ${providerId} returned fields that are not an object.`,
      );
    }
    for (const [key, value] of Object.entries(candidate.fields)) {
      if (typeof value !== 'string') {
        throw new Error(
          `Search provider ${providerId} field "${key}" must be a string.`,
        );
      }
      fields[key] = value;
    }
  }
  return {
    id: candidate.id,
    title: candidate.title,
    snippet: candidate.snippet ?? null,
    householdId: candidate.householdId,
    ...(candidate.resource === undefined
      ? {}
      : { resource: candidate.resource }),
    ...(candidate.ownership === undefined
      ? {}
      : { ownership: candidate.ownership }),
    ...(candidate.sensitivity === undefined
      ? {}
      : { sensitivity: candidate.sensitivity }),
    ...(candidate.ownerUserId === undefined
      ? {}
      : { ownerUserId: candidate.ownerUserId }),
    fields,
  };
}

function searchableText(
  provider: SearchProviderRegistration,
  row: ReadCandidate,
): string[] {
  return [
    row.title,
    row.snippet ?? '',
    provider.contract.recordType,
    ...provider.contract.aliases,
    ...Object.values(row.fields),
  ];
}

function isResource(value: PermissionResource): boolean {
  return (
    typeof value.type === 'string' &&
    value.type.trim() !== '' &&
    typeof value.id === 'string' &&
    value.id.trim() !== ''
  );
}
