import { describe, expect, it, vi } from 'vitest';
import {
  clearDraft,
  draftStorageKey,
  readDraft,
  writeDraft,
  writeSessionDraft,
} from './draft-storage.js';

describe('draft storage', () => {
  it('uses the vita.draft key on the store it is given', () => {
    const storage = memoryStore();
    expect(draftStorageKey('sample', 'note')).toBe('vita.draft.sample.note');
    writeDraft(storage, 'sample', 'note', 'Soup');
    expect(readDraft(storage, 'sample', 'note')).toBe('Soup');
    clearDraft(storage, 'sample', 'note');
    expect(readDraft(storage, 'sample', 'note')).toBeNull();
    expect(storage.keys()).toEqual([]);
  });

  it('writes sessionStorage and does not write localStorage', () => {
    const localSet = vi.spyOn(localStorage, 'setItem');
    const sessionSet = vi.spyOn(sessionStorage, 'setItem');
    writeSessionDraft('sample', 'note', 'Soup');
    expect(sessionStorage.getItem('vita.draft.sample.note')).toBe('Soup');
    expect(sessionSet).toHaveBeenCalledWith('vita.draft.sample.note', 'Soup');
    expect(localSet).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
    sessionStorage.clear();
    localSet.mockRestore();
    sessionSet.mockRestore();
  });
});

function memoryStore(): {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  keys(): string[];
} {
  const values = new Map<string, string>();
  return {
    getItem(key) {
      return values.get(key) ?? null;
    },
    setItem(key, value) {
      values.set(key, value);
    },
    removeItem(key) {
      values.delete(key);
    },
    keys() {
      return [...values.keys()];
    },
  };
}
