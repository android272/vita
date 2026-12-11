import { describe, expect, it } from 'vitest';
import { whereNotDeleted } from './where-active.js';

describe('whereNotDeleted', () => {
  it('excludes soft-deleted rows', () => {
    expect(whereNotDeleted()).toEqual({ deletedAt: null });
  });

  it('keeps the caller filter and forces deletedAt to null', () => {
    const deletedAt = new Date('2026-01-01T00:00:00.000Z');

    expect(whereNotDeleted({ id: 'row-1', deletedAt })).toEqual({
      id: 'row-1',
      deletedAt: null,
    });
  });
});
