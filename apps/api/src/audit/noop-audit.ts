import type { AuditRecorder } from './audit-types.js';

/** Unit tests that construct services without Nest can pass this recorder. */
export function noopAuditRecorder(): AuditRecorder {
  return {
    record: async () => undefined,
    recordRead: async () => undefined,
    recordDownload: async () => undefined,
    recordExport: async () => undefined,
  };
}
