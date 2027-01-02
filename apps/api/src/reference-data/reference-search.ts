import { ReferenceDataValidationError } from './reference-data.errors.js';
import { emptyToNull } from './reference-data.registry.js';
import type { ReferenceSearchParams } from './reference-data.types.js';

export const REFERENCE_SEARCH_QUERY_MAX = 200;
export const REFERENCE_SEARCH_DEFAULT_LIMIT = 20;
export const REFERENCE_SEARCH_MAX_LIMIT = 50;
export const REFERENCE_SEARCH_MAX_OFFSET = 10_000;
export const REFERENCE_SEARCH_TRIGRAM_MIN_LENGTH = 5;
export const REFERENCE_SEARCH_TEXT_CONFIG = 'simple';
export const REFERENCE_SEARCH_WORD_SIMILARITY_THRESHOLD_TEXT = '0.5';

export interface ParsedReferenceSearch {
  query: string;
  domain: string | null;
  entityKind: string | null;
  classificationScheme: string | null;
  classificationTerm: string | null;
  source: string | null;
  limit: number;
  offset: number;
  likePattern: string;
  tsQuery: string | null;
  useTrigram: boolean;
}

export function parseReferenceSearchParams(
  input: ReferenceSearchParams,
): ParsedReferenceSearch {
  const query = readQuery(input.q);
  const escaped = escapeLike(query);
  return {
    query,
    domain: readOptionalToken(input.domain, 'Domain'),
    entityKind: readOptionalToken(input.entityKind, 'Entity kind'),
    classificationScheme: readOptionalToken(
      input.classificationScheme,
      'Classification scheme',
    ),
    classificationTerm: readOptionalToken(
      input.classificationTerm,
      'Classification term',
    ),
    source: readOptionalToken(input.source, 'Source'),
    limit: readBoundedInt(
      input.limit,
      'Limit',
      REFERENCE_SEARCH_DEFAULT_LIMIT,
      1,
      REFERENCE_SEARCH_MAX_LIMIT,
    ),
    offset: readBoundedInt(
      input.offset,
      'Offset',
      0,
      0,
      REFERENCE_SEARCH_MAX_OFFSET,
    ),
    likePattern: `%${escaped}%`,
    tsQuery: referenceSearchTsQuery(query),
    useTrigram: query.length >= REFERENCE_SEARCH_TRIGRAM_MIN_LENGTH,
  };
}

export function referenceSearchTsQuery(query: string): string | null {
  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 2);
  if (tokens.length === 0) {
    return null;
  }
  return tokens.map((token) => `${token}:*`).join(' & ');
}

export function escapeLike(query: string): string {
  return query.replace(/[\\%_]/g, (character) => `\\${character}`);
}

function readQuery(value: unknown): string {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value !== 'string') {
    throw new ReferenceDataValidationError('Search query must be text.');
  }
  const query = value.trim().replace(/\s+/g, ' ');
  if (query.length > REFERENCE_SEARCH_QUERY_MAX) {
    throw new ReferenceDataValidationError('Search query is too long.');
  }
  return query;
}

function readOptionalToken(value: unknown, label: string): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new ReferenceDataValidationError(`${label} must be text.`);
  }
  return emptyToNull(value);
}

function readBoundedInt(
  value: unknown,
  label: string,
  fallback: number,
  min: number,
  max: number,
): number {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }
  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string'
        ? Number(value)
        : Number.NaN;
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new ReferenceDataValidationError(
      `${label} must be an integer from ${min} to ${max}.`,
    );
  }
  return parsed;
}
