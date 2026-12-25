import type {
  JsonObject,
  ModuleManifest,
  PermissionResource,
  RecordOwnership,
  RecordSensitivity,
  WidgetContract,
} from '@vita/contracts';
import type { AuthorizationPrincipal } from '../authorization/authorization.service.js';

export type WidgetProviderStatus = 'loading' | 'empty' | 'error' | 'ready';

export interface WidgetCandidate {
  id: string;
  title: string;
  snippet?: string;
  /** Household that owns the row. Core drops every other household. */
  householdId: string | null;
  resource?: PermissionResource;
  ownership?: RecordOwnership;
  sensitivity?: RecordSensitivity;
  ownerUserId?: string | null;
}

export interface WidgetProviderResult {
  state: WidgetProviderStatus;
  rows?: readonly WidgetCandidate[];
  message?: string;
}

export interface WidgetProviderContext {
  principal: AuthorizationPrincipal;
  config: JsonObject;
}

/**
 * Code bound to one manifest `widgets` entry.
 * The provider must return rows it believes are authorized.
 * Core checks again and drops anything the caller cannot open.
 */
export interface WidgetProviderRegistration {
  moduleId: string;
  contract: WidgetContract;
  provide(context: WidgetProviderContext): Promise<WidgetProviderResult>;
}

export interface WidgetCatalog {
  manifests(): readonly ModuleManifest[];
  providers(): readonly WidgetProviderRegistration[];
}

export const WIDGET_CATALOG = Symbol('WIDGET_CATALOG');
