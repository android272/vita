/**
 * Workspace contract (docs/MODULES.md section 5).
 * Core stores one `WorkspaceState` per user and module (`workspaceKey` `default`).
 * The module serializes UI state and restores it, or lands safely.
 * Saved JSON is not a grant. Credentials, tokens, food-log notes, symptoms,
 * and private shopping content do not belong in this document.
 * Draft text uses `sessionStorage`, never `localStorage`.
 */
export interface WorkspaceStateDocument {
  schemaVersion: number;
  destination: string | null;
  selectedRecordId: string | null;
  tabs: readonly string[];
  filters: Readonly<Record<string, string>>;
  sort: string | null;
  scroll: number | null;
}

export type WorkspaceRestoreFailure =
  'unknown-version' | 'missing-record' | 'unauthorized' | 'invalid';

export type WorkspaceRestoreResult =
  | { status: 'restored'; state: WorkspaceStateDocument }
  | { status: 'landing'; reason: WorkspaceRestoreFailure };

export interface WorkspaceContract {
  serialize(): WorkspaceStateDocument;
  restore(json: unknown): WorkspaceRestoreResult;
  hasUnsavedChanges(): boolean;
}
