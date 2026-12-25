import type { RecordOwnership, RecordSensitivity } from '@vita/contracts';
import type { AuthorizationPrincipal } from '../authorization/authorization.service.js';

export interface ExportRecord {
  moduleId: string;
  resourceType: string;
  resourceId: string;
  householdId: string;
  sensitivity: RecordSensitivity;
  ownership: RecordOwnership;
  ownerUserId: string | null;
  /** Authorized projection. Must omit fields the caller cannot open. */
  body: Record<string, unknown>;
}

export interface ExportRegistration {
  moduleId: string;
  resourceType: string;
  permission: string;
  load(
    principal: AuthorizationPrincipal,
    resourceId: string,
  ): Promise<ExportRecord | null>;
}

export interface ExportCatalog {
  exporters(): readonly ExportRegistration[];
}

export const EXPORT_CATALOG = Symbol('EXPORT_CATALOG');
