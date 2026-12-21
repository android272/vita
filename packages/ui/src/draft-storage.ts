/**
 * Non-sensitive unsaved text.
 * The key is `vita.draft.<moduleId>.<draftId>`.
 * Callers pass session storage. Do not pass a store that survives the browser session.
 * Credentials, tokens, food-log notes, symptoms, and private shopping text
 * do not belong here.
 */

const MODULE_ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const DRAFT_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;

export interface DraftStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function draftStorageKey(moduleId: string, draftId: string): string {
  if (!MODULE_ID.test(moduleId)) {
    throw new Error('Draft module id must be lowercase kebab-case.');
  }
  if (!DRAFT_ID.test(draftId)) {
    throw new Error('Draft id must be a short token.');
  }
  return `vita.draft.${moduleId}.${draftId}`;
}

export function readDraft(
  storage: Pick<DraftStore, 'getItem'>,
  moduleId: string,
  draftId: string,
): string | null {
  return storage.getItem(draftStorageKey(moduleId, draftId));
}

export function writeDraft(
  storage: Pick<DraftStore, 'setItem'>,
  moduleId: string,
  draftId: string,
  value: string,
): void {
  storage.setItem(draftStorageKey(moduleId, draftId), value);
}

export function clearDraft(
  storage: Pick<DraftStore, 'removeItem'>,
  moduleId: string,
  draftId: string,
): void {
  storage.removeItem(draftStorageKey(moduleId, draftId));
}

export function readSessionDraft(
  moduleId: string,
  draftId: string,
): string | null {
  return readDraft(sessionStorage, moduleId, draftId);
}

export function writeSessionDraft(
  moduleId: string,
  draftId: string,
  value: string,
): void {
  writeDraft(sessionStorage, moduleId, draftId, value);
}

export function clearSessionDraft(moduleId: string, draftId: string): void {
  clearDraft(sessionStorage, moduleId, draftId);
}
