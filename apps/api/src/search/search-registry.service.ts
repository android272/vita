import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { ModuleManifest } from '@vita/contracts';
import { SearchRegistrationError } from './search-errors.js';
import {
  bindSearchProviders,
  type BoundSearch,
} from './search-registration.js';
import {
  SEARCH_CATALOG,
  type SearchCatalog,
  type SearchProviderRegistration,
} from './search-types.js';

/**
 * Binds manifest search providers at startup.
 * Assignment happens only after `bindSearchProviders` returns.
 */
@Injectable()
export class SearchRegistry implements OnModuleInit {
  private bound: BoundSearch | undefined;

  constructor(
    @Inject(SEARCH_CATALOG) private readonly catalog: SearchCatalog,
  ) {}

  onModuleInit(): void {
    this.install(this.catalog.manifests(), this.catalog.providers());
  }

  load(
    manifests: readonly ModuleManifest[],
    providers: readonly SearchProviderRegistration[],
  ): void {
    this.install(manifests, providers);
  }

  register(
    manifests: readonly ModuleManifest[],
    registration: SearchProviderRegistration,
  ): void {
    const current = this.requireBound().registrations();
    this.install(manifests, [...current, registration]);
  }

  list(): readonly SearchProviderRegistration[] {
    return this.requireBound().list();
  }

  private install(
    manifests: readonly ModuleManifest[],
    providers: readonly SearchProviderRegistration[],
  ): void {
    this.bound = bindSearchProviders(manifests, providers);
  }

  private requireBound(): BoundSearch {
    if (this.bound === undefined) {
      throw new SearchRegistrationError('Search registry is not started.');
    }
    return this.bound;
  }
}
