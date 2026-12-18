import { describe, expect, it } from 'vitest';
import {
  isForeignKeyConstraintError,
  isUniqueConstraintError,
  prismaErrorCode,
  uniqueConstraintFields,
} from './prisma-error.js';

describe('prisma errors', () => {
  it('reads a unique-constraint code and its columns', () => {
    const error = new Error('Unique constraint failed');
    error.name = 'PrismaClientKnownRequestError';
    Object.assign(error, { code: 'P2002', meta: { target: ['email'] } });

    expect(prismaErrorCode(error)).toBe('P2002');
    expect(isUniqueConstraintError(error)).toBe(true);
    expect(uniqueConstraintFields(error)).toEqual(['email']);
    expect(isForeignKeyConstraintError(error)).toBe(false);
  });

  it('reads the constraint name when the driver adapter omits meta.target', () => {
    const error = new Error(
      'Unique constraint failed on the constraint: `User_email_key`',
    );
    error.name = 'PrismaClientKnownRequestError';
    Object.assign(error, { code: 'P2002', meta: { modelName: 'User' } });

    expect(uniqueConstraintFields(error)).toEqual(['User_email_key']);
  });

  it('ignores errors that are not Prisma known-request errors', () => {
    const error = new Error('nope');
    expect(prismaErrorCode(error)).toBeUndefined();
    expect(uniqueConstraintFields(error)).toEqual([]);
    expect(
      isForeignKeyConstraintError({
        name: 'PrismaClientKnownRequestError',
        code: 'P2003',
      }),
    ).toBe(true);
  });
});
