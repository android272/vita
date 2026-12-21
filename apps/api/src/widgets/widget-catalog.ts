import { Injectable } from '@nestjs/common';
import type { ModuleManifest } from '@vita/contracts';
import {
  loadMonorepoModules,
  repoRootFromModule,
} from '../registry/load-modules.js';
import {
  WIDGET_CATALOG,
  type WidgetCatalog,
  type WidgetProviderRegistration,
} from './widget-types.js';

export { WIDGET_CATALOG, type WidgetCatalog };

/**
 * Composition root for widget data providers.
 * Core does not branch on module id. This wave ships no module widgets.
 */
export const WIDGET_PROVIDERS: readonly WidgetProviderRegistration[] = [];

@Injectable()
export class MonorepoWidgetCatalog implements WidgetCatalog {
  manifests(): readonly ModuleManifest[] {
    return loadMonorepoModules(repoRootFromModule(import.meta.url));
  }

  providers(): readonly WidgetProviderRegistration[] {
    return WIDGET_PROVIDERS;
  }
}
