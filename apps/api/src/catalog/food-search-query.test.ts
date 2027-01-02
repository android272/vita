import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FOOD_SEARCH_TEXT_CONFIG } from './food-search-rank.js';
import {
  FOOD_SEARCH_DEFAULT_LIMIT,
  FOOD_SEARCH_MAX_LIMIT,
  FOOD_SEARCH_MAX_OFFSET,
  FOOD_SEARCH_QUERY_MAX,
  InvalidFoodSearchError,
  escapeFoodSearchLike,
  foodSearchTsQuery,
  parseFoodSearchParams,
} from './food-search-query.js';

describe('parseFoodSearchParams', () => {
  it('trims the query and applies default pagination', () => {
    expect(
      parseFoodSearchParams({
        q: '  chicken   breast ',
        source: undefined,
        limit: undefined,
        offset: undefined,
      }),
    ).toMatchObject({
      query: 'chicken breast',
      source: null,
      limit: FOOD_SEARCH_DEFAULT_LIMIT,
      offset: 0,
      likePattern: '%chicken breast%',
      prefixPattern: 'chicken breast%',
      tsQuery: 'chicken:* & breast:*',
      useTrigram: true,
    });
  });

  it('accepts a source and an explicit page', () => {
    expect(
      parseFoodSearchParams({
        q: 'oat',
        source: 'USDA_FDC',
        limit: '2',
        offset: '4',
      }),
    ).toMatchObject({
      query: 'oat',
      source: 'USDA_FDC',
      limit: 2,
      offset: 4,
      useTrigram: false,
    });
    expect(
      parseFoodSearchParams({
        q: 'oat',
        source: 'CNF',
        limit: undefined,
        offset: undefined,
      }).source,
    ).toBe('CNF');
    expect(
      parseFoodSearchParams({
        q: 'oat',
        source: 'OPEN_FOOD_FACTS',
        limit: undefined,
        offset: undefined,
      }).source,
    ).toBe('OPEN_FOOD_FACTS');
  });

  it('treats a blank source as no filter', () => {
    expect(
      parseFoodSearchParams({
        q: 'milk',
        source: '  ',
        limit: '',
        offset: '',
      }).source,
    ).toBeNull();
  });

  it('rejects a missing query, a bad source, and a page outside the bounds', () => {
    expect(() =>
      parseFoodSearchParams({
        q: '   ',
        source: undefined,
        limit: undefined,
        offset: undefined,
      }),
    ).toThrow(new InvalidFoodSearchError('Search query is required.'));
    expect(() =>
      parseFoodSearchParams({
        q: 'milk',
        source: 'usda',
        limit: undefined,
        offset: undefined,
      }),
    ).toThrow('Source must be USDA_FDC, CNF, OPEN_FOOD_FACTS, VITA, or USER.');
    expect(() =>
      parseFoodSearchParams({
        q: 'milk',
        source: undefined,
        limit: '0',
        offset: undefined,
      }),
    ).toThrow(`Limit must be between 1 and ${FOOD_SEARCH_MAX_LIMIT}.`);
    expect(() =>
      parseFoodSearchParams({
        q: 'milk',
        source: undefined,
        limit: '20.5',
        offset: undefined,
      }),
    ).toThrow('Limit must be a whole number.');
    expect(() =>
      parseFoodSearchParams({
        q: 'milk',
        source: undefined,
        limit: undefined,
        offset: String(FOOD_SEARCH_MAX_OFFSET + 1),
      }),
    ).toThrow(`Offset must be between 0 and ${FOOD_SEARCH_MAX_OFFSET}.`);
    expect(() =>
      parseFoodSearchParams({
        q: ['milk', 'oat'],
        source: undefined,
        limit: undefined,
        offset: undefined,
      }),
    ).toThrow('Search query must be a single value.');
  });

  it('rejects control characters and an overlong query', () => {
    expect(() =>
      parseFoodSearchParams({
        q: 'milk\nshake',
        source: undefined,
        limit: undefined,
        offset: undefined,
      }),
    ).toThrow('Search query cannot include control characters.');
    expect(() =>
      parseFoodSearchParams({
        q: 'a'.repeat(FOOD_SEARCH_QUERY_MAX + 1),
        source: undefined,
        limit: undefined,
        offset: undefined,
      }),
    ).toThrow(
      `Search query must be ${FOOD_SEARCH_QUERY_MAX} characters or fewer.`,
    );
  });
});

describe('food search text', () => {
  it('builds a prefix tsquery and escapes like wildcards', () => {
    expect(foodSearchTsQuery('Garlic!')).toBe('garlic:*');
    expect(foodSearchTsQuery('a')).toBeNull();
    expect(foodSearchTsQuery('100% milk_')).toBe('100:* & milk:*');
    expect(escapeFoodSearchLike('100% milk_\\')).toBe('100\\% milk\\_\\\\');
  });

  it('keeps the migration text config aligned with search', () => {
    const sql = readFileSync(
      new URL(
        '../../prisma/migrations/20270102070000_baseline/migration.sql',
        import.meta.url,
      ),
      'utf8',
    );
    expect(sql).toContain(`to_tsvector(\n    '${FOOD_SEARCH_TEXT_CONFIG}'`);
    expect(sql).toContain('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    expect(sql).toContain('ReferenceEntity_canonicalName_trgm_idx');
    expect(sql).toContain('gin_trgm_ops');
    expect(sql).toContain('ReferenceEntity_searchVector_idx');
    expect(sql).toContain('CREATE TRIGGER reference_entity_search_vector');
    const searchFn = sql.slice(
      sql.indexOf(
        'CREATE OR REPLACE FUNCTION reference_entity_search_vector()',
      ),
      sql.indexOf('CREATE TRIGGER reference_entity_search_vector'),
    );
    expect(searchFn.toLowerCase()).not.toContain('http');
  });
});
