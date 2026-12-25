import type {
  ModuleManifest,
  PermissionResource,
  RecordOwnership,
  RecordSensitivity,
  SearchContract,
} from '@vita/contracts';
import type { AuthorizationPrincipal } from '../authorization/authorization.service.js';

export interface SearchCandidate {
  id: string;
  title: string;
  snippet?: string;
  /** Household that owns the row. Core drops every other household. */
  householdId: string | null;
  resource?: PermissionResource;
  ownership?: RecordOwnership;
  sensitivity?: RecordSensitivity;
  ownerUserId?: string | null;
  /** Domain field values Core may match. Keys should be the contract fields. */
  fields?: Readonly<Record<string, string>>;
}

export interface SearchProviderContext {
  principal: AuthorizationPrincipal;
  query: string;
}

/**
 * Code bound to one manifest `searchProviders` entry.
 * The provider returns rows it believes the caller may open.
 * Core drops the rest before ranking, including other households.
 */
export interface SearchProviderRegistration {
  moduleId: string;
  contract: SearchContract;
  search(context: SearchProviderContext): Promise<readonly SearchCandidate[]>;
}

export interface SearchCatalog {
  manifests(): readonly ModuleManifest[];
  providers(): readonly SearchProviderRegistration[];
}

export const SEARCH_CATALOG = Symbol('SEARCH_CATALOG');
