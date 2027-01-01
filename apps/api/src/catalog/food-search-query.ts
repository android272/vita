import { FOOD_SOURCES, isFoodSource, type FoodSource } from '@vita/types';
import { hasControlCharacter } from '../repository/plain-text.js';
import { FOOD_SEARCH_TRIGRAM_MIN_LENGTH } from './food-search-rank.js';

export const FOOD_SEARCH_QUERY_MAX = 200;
export const FOOD_SEARCH_DEFAULT_LIMIT = 20;
export const FOOD_SEARCH_MAX_LIMIT = 50;
export const FOOD_SEARCH_MAX_OFFSET = 10_000;

export class InvalidFoodSearchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidFoodSearchError';
  }
}

export interface FoodSearchParams {
  q: unknown;
  source: unknown;
  limit: unknown;
  offset: unknown;
}

/** A search the catalog can run. Patterns are already escaped. */
export interface ParsedFoodSearch {
  query: string;
  source: FoodSource | null;
  limit: number;
  offset: number;
  likePattern: string;
  prefixPattern: string;
  tsQuery: string | null;
  useTrigram: boolean;
}

export function parseFoodSearchParams(
  input: FoodSearchParams,
): ParsedFoodSearch {
  const query = readQuery(input.q);
  const escaped = escapeFoodSearchLike(query);
  return {
    query,
    source: readSource(input.source),
    limit: readBoundedInt(
      input.limit,
      'Limit',
      FOOD_SEARCH_DEFAULT_LIMIT,
      1,
      FOOD_SEARCH_MAX_LIMIT,
    ),
    offset: readBoundedInt(
      input.offset,
      'Offset',
      0,
      0,
      FOOD_SEARCH_MAX_OFFSET,
    ),
    likePattern: `%${escaped}%`,
    prefixPattern: `${escaped.toLowerCase()}%`,
    tsQuery: foodSearchTsQuery(query),
    useTrigram: query.length >= FOOD_SEARCH_TRIGRAM_MIN_LENGTH,
  };
}

/** Tokens of the query as a prefix `tsquery`. Null when nothing qualifies. */
export function foodSearchTsQuery(query: string): string | null {
  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 2);
  if (tokens.length === 0) {
    return null;
  }
  return tokens.map((token) => `${token}:*`).join(' & ');
}

/** Escapes `\`, `%`, and `_` for `LIKE ... ESCAPE '\'`. */
export function escapeFoodSearchLike(query: string): string {
  return query.replace(/[\\%_]/g, (character) => `\\${character}`);
}

function readQuery(value: unknown): string {
  const text = readSingle(value, 'Search query');
  if (text === undefined || text.trim() === '') {
    throw new InvalidFoodSearchError('Search query is required.');
  }
  if (hasControlCharacter(text)) {
    throw new InvalidFoodSearchError(
      'Search query cannot include control characters.',
    );
  }
  const query = text.trim().replaceAll(/\s+/g, ' ');
  if (query.length > FOOD_SEARCH_QUERY_MAX) {
    throw new InvalidFoodSearchError(
      `Search query must be ${FOOD_SEARCH_QUERY_MAX} characters or fewer.`,
    );
  }
  return query;
}

function readSource(value: unknown): FoodSource | null {
  const source = readSingle(value, 'Source');
  if (source === undefined || source.trim() === '') {
    return null;
  }
  if (!isFoodSource(source)) {
    throw new InvalidFoodSearchError(
      `Source must be ${formatFoodSources(FOOD_SOURCES)}.`,
    );
  }
  return source;
}

function readBoundedInt(
  value: unknown,
  label: string,
  defaultValue: number,
  min: number,
  max: number,
): number {
  const text = readSingle(value, label);
  if (text === undefined || text.trim() === '') {
    return defaultValue;
  }
  if (!/^[0-9]+$/.test(text)) {
    throw new InvalidFoodSearchError(`${label} must be a whole number.`);
  }
  const parsed = Number(text);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new InvalidFoodSearchError(
      `${label} must be between ${min} and ${max}.`,
    );
  }
  return parsed;
}

function formatFoodSources(sources: readonly string[]): string {
  if (sources.length === 0) {
    return '';
  }
  if (sources.length === 1) {
    return sources[0] ?? '';
  }
  return `${sources.slice(0, -1).join(', ')}, or ${sources[sources.length - 1]}`;
}

function readSingle(value: unknown, label: string): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (Array.isArray(value)) {
    throw new InvalidFoodSearchError(`${label} must be a single value.`);
  }
  if (typeof value !== 'string') {
    throw new InvalidFoodSearchError(`${label} must be a string.`);
  }
  return value;
}
