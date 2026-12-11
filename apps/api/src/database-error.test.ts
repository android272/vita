import { describe, expect, it } from 'vitest';
import { databaseErrorMessage } from './database-error.js';

describe('databaseErrorMessage', () => {
  it('prefixes the driver error and hides connection URLs', () => {
    const error = new Error(
      'connect ECONNREFUSED postgresql://vita:vita@127.0.0.1:5432/vita',
    );

    expect(databaseErrorMessage(error)).toBe(
      'Database is unreachable: connect ECONNREFUSED postgresql://***',
    );
  });

  it('joins aggregate errors from the connection pool', () => {
    const error = new AggregateError([
      new Error('connect ECONNREFUSED 127.0.0.1:5432'),
      new Error('timeout'),
    ]);

    expect(databaseErrorMessage(error)).toBe(
      'Database is unreachable: connect ECONNREFUSED 127.0.0.1:5432; timeout',
    );
  });

  it('keeps the unreachable-server sentence from a Prisma error', () => {
    const error = new Error(
      "Invalid `prisma.$queryRaw()` invocation:\n\nRaw query failed. Code: `N/A`. Message: `Can't reach database server at postgres`",
    );

    expect(databaseErrorMessage(error)).toBe(
      "Database is unreachable: Can't reach database server at postgres",
    );
  });

  it('uses a fallback when the error has no message', () => {
    expect(databaseErrorMessage('down')).toBe(
      'Database is unreachable: Unknown database error',
    );
  });
});
