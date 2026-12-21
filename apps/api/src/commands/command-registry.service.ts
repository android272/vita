import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { ModuleManifest } from '@vita/contracts';
import { CommandRegistrationError } from './command-errors.js';
import { bindCommands, type BoundCommands } from './command-registration.js';
import {
  COMMAND_CATALOG,
  type CommandCatalog,
  type CommandRegistration,
} from './command-types.js';

/**
 * Binds manifest commands to handlers at startup.
 * `load` and `register` replace the catalog only after `bindCommands` returns.
 * A failed bind leaves the previous catalog in place, including an empty one.
 */
@Injectable()
export class CommandRegistry implements OnModuleInit {
  private bound: BoundCommands | undefined;

  constructor(
    @Inject(COMMAND_CATALOG) private readonly catalog: CommandCatalog,
  ) {}

  onModuleInit(): void {
    this.install(this.catalog.manifests(), this.catalog.handlers());
  }

  /** Replace the catalog. Throws before assignment when binding fails. */
  load(
    manifests: readonly ModuleManifest[],
    handlers: readonly CommandRegistration[],
  ): void {
    this.install(manifests, handlers);
  }

  /**
   * Add one handler to the current catalog.
   * The same contract registered again stays one entry.
   * A failure throws and does not add a ghost entry.
   */
  register(
    manifests: readonly ModuleManifest[],
    registration: CommandRegistration,
  ): void {
    const current = this.requireBound().registrations();
    this.install(manifests, [...current, registration]);
  }

  list(): readonly CommandRegistration[] {
    return this.requireBound().list();
  }

  find(id: string): CommandRegistration | undefined {
    return this.requireBound()
      .list()
      .find((registration) => registration.contract.id === id);
  }

  schemaFor(id: string) {
    return this.requireBound().schemaFor(id);
  }

  private install(
    manifests: readonly ModuleManifest[],
    handlers: readonly CommandRegistration[],
  ): void {
    const next = bindCommands(manifests, handlers);
    this.bound = next;
  }

  private requireBound(): BoundCommands {
    if (this.bound === undefined) {
      throw new CommandRegistrationError('Command registry is not started.');
    }
    return this.bound;
  }
}
