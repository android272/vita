import { describe, expect, it } from 'vitest';
import { readDatabaseUrl } from './database-url.js';

describe('readDatabaseUrl', () => {
  it('returns a PostgreSQL connection string', () => {
    expect(
      readDatabaseUrl({
        DATABASE_URL: ' postgresql://vita:vita@postgres:5432/vita ',
      }),
    ).toBe('postgresql://vita:vita@postgres:5432/vita');
  });

  it('accepts the postgres:// scheme', () => {
    expect(
      readDatabaseUrl({ DATABASE_URL: 'postgres://vita@localhost/vita' }),
    ).toBe('postgres://vita@localhost/vita');
  });

  it('throws when DATABASE_URL is missing', () => {
    expect(() => readDatabaseUrl({})).toThrow(/DATABASE_URL is not set/);
    expect(() => readDatabaseUrl({ DATABASE_URL: '   ' })).toThrow(
      /DATABASE_URL is not set/,
    );
  });

  it('throws when DATABASE_URL is not PostgreSQL', () => {
    expect(() =>
      readDatabaseUrl({ DATABASE_URL: 'mysql://vita:vita@localhost/vita' }),
    ).toThrow(/must be a PostgreSQL connection string/);
  });
});
