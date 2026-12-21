import { describe, expect, it } from 'vitest';
import {
  emptyWorkspaceState,
  parseStoredWorkspace,
  parseWorkspaceWrite,
  WorkspaceDocumentError,
  WORKSPACE_SCHEMA_VERSION,
} from './workspace-document.js';

const saved = {
  schemaVersion: WORKSPACE_SCHEMA_VERSION,
  destination: '/recipes/1',
  selectedRecordId: 'recipe-1',
  tabs: ['ingredients'],
  filters: { category: 'soup' },
  sort: 'name',
  scroll: 12,
};

describe('workspace documents', () => {
  it('accepts a versioned document and rejects a client user id', () => {
    expect(parseWorkspaceWrite(saved)).toEqual(saved);
    expect(() =>
      parseWorkspaceWrite({ ...saved, userId: 'someone-else' }),
    ).toThrow(WorkspaceDocumentError);
    expect(() => parseWorkspaceWrite({ ...saved, schemaVersion: 99 })).toThrow(
      /not supported/,
    );
  });

  it('rejects credentials, notes, symptoms, and private shopping content', () => {
    expect(() =>
      parseWorkspaceWrite({ ...saved, filters: { password: 'hunter2' } }),
    ).toThrow(/cannot be stored/);
    expect(() =>
      parseWorkspaceWrite({ ...saved, filters: { symptoms: 'headache' } }),
    ).toThrow(/cannot be stored/);
    expect(() =>
      parseWorkspaceWrite({
        ...saved,
        destination: 'Bearer secret-token',
      }),
    ).toThrow(/credential or token/);
    try {
      parseWorkspaceWrite({ ...saved, filters: { note: 'private symptom' } });
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(WorkspaceDocumentError);
      expect(error instanceof Error ? error.message : '').not.toContain(
        'private symptom',
      );
    }
  });

  it('discards invalid and unknown-version JSON on read', () => {
    expect(parseStoredWorkspace(1, saved)).toEqual({ ok: true, state: saved });
    expect(parseStoredWorkspace(99, { ...saved, schemaVersion: 99 })).toEqual({
      ok: false,
      reason: 'unknown-version',
    });
    expect(parseStoredWorkspace(1, ['not', 'an', 'object'])).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(parseStoredWorkspace(1, { ...saved, password: 'hunter2' })).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(emptyWorkspaceState().schemaVersion).toBe(1);
  });
});
