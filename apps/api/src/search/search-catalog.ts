import { Injectable } from '@nestjs/common';
import type { ModuleManifest } from '@vita/contracts';
import { kitchenSearchProviders } from '../modules/kitchen-surfaces.js';
import { sampleSearchProviders } from '../modules/sample/sample.search.js';
import {
  loadMonorepoModules,
  repoRootFromModule,
} from '../registry/load-modules.js';
import {
  SEARCH_CATALOG,
  type SearchCatalog,
  type SearchProviderRegistration,
} from './search-types.js';

export { SEARCH_CATALOG, type SearchCatalog };

/**
 * Composition root for search providers.
 * Core does not branch on module id.
 */
export const SEARCH_PROVIDERS: readonly SearchProviderRegistration[] = [
  ...sampleSearchProviders(),
  ...kitchenSearchProviders(),
];

@Injectable()
export class MonorepoSearchCatalog implements SearchCatalog {
  manifests(): readonly ModuleManifest[] {
    return loadMonorepoModules(repoRootFromModule(import.meta.url));
  }

  providers(): readonly SearchProviderRegistration[] {
    return SEARCH_PROVIDERS;
  }
}
