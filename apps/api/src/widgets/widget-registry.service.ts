import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { ModuleManifest } from '@vita/contracts';
import { WidgetRegistrationError } from './widget-errors.js';
import { bindWidgets, type BoundWidgets } from './widget-registration.js';
import {
  WIDGET_CATALOG,
  type WidgetCatalog,
  type WidgetProviderRegistration,
} from './widget-types.js';

/**
 * Binds manifest widgets to data providers at startup.
 * Assignment happens only after `bindWidgets` returns.
 */
@Injectable()
export class WidgetRegistry implements OnModuleInit {
  private bound: BoundWidgets | undefined;

  constructor(
    @Inject(WIDGET_CATALOG) private readonly catalog: WidgetCatalog,
  ) {}

  onModuleInit(): void {
    this.install(this.catalog.manifests(), this.catalog.providers());
  }

  load(
    manifests: readonly ModuleManifest[],
    providers: readonly WidgetProviderRegistration[],
  ): void {
    this.install(manifests, providers);
  }

  register(
    manifests: readonly ModuleManifest[],
    registration: WidgetProviderRegistration,
  ): void {
    const current = this.requireBound().registrations();
    this.install(manifests, [...current, registration]);
  }

  list(): readonly WidgetProviderRegistration[] {
    return this.requireBound().list();
  }

  find(id: string): WidgetProviderRegistration | undefined {
    return this.list().find((provider) => provider.contract.id === id);
  }

  schemaFor(id: string) {
    return this.requireBound().schemaFor(id);
  }

  private install(
    manifests: readonly ModuleManifest[],
    providers: readonly WidgetProviderRegistration[],
  ): void {
    this.bound = bindWidgets(manifests, providers);
  }

  private requireBound(): BoundWidgets {
    if (this.bound === undefined) {
      throw new WidgetRegistrationError('Widget registry is not started.');
    }
    return this.bound;
  }
}
