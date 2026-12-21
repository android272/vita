import { readClientHouseholdId } from '../authorization/client-household.js';
import { isRecord, unknownKeys } from '../platform/platform-http.js';
import { WorkspaceDocumentError } from './workspace-document.js';

const WRITE_KEYS = [
  'schemaVersion',
  'destination',
  'selectedRecordId',
  'tabs',
  'filters',
  'sort',
  'scroll',
  'householdId',
] as const;

/**
 * Splits an optional household claim from the workspace document.
 * `userId` is not a document field and is rejected with the other extras.
 */
export function parseWorkspaceBody(body: unknown): {
  document: unknown;
  clientHouseholdId?: string;
} {
  if (!isRecord(body)) {
    throw new WorkspaceDocumentError('Workspace state must be a JSON object.');
  }
  const extras = unknownKeys(body, WRITE_KEYS);
  if (extras.length > 0) {
    throw new WorkspaceDocumentError(
      `Workspace state includes fields outside the document: ${extras.sort().join(', ')}.`,
    );
  }
  const claim = readClientHouseholdId(body);
  const document: Record<string, unknown> = { ...body };
  delete document.householdId;
  return {
    document,
    ...(claim.supplied ? { clientHouseholdId: claim.householdId } : {}),
  };
}
