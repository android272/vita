import { Injectable } from '@nestjs/common';
import type { ModuleManifest } from '@vita/contracts';
import {
  loadMonorepoModules,
  repoRootFromModule,
} from '../registry/load-modules.js';
import {
  COMMAND_CATALOG,
  type CommandCatalog,
  type CommandRegistration,
} from './command-types.js';

export { COMMAND_CATALOG, type CommandCatalog };

/**
 * Composition root for command handlers.
 * Adding a module's commands means exporting its registrations and listing
 * them here. The dispatcher does not branch on module id.
 * This wave ships no module commands.
 */
export const COMMAND_HANDLERS: readonly CommandRegistration[] = [];

@Injectable()
export class MonorepoCommandCatalog implements CommandCatalog {
  manifests(): readonly ModuleManifest[] {
    return loadMonorepoModules(repoRootFromModule(import.meta.url));
  }

  handlers(): readonly CommandRegistration[] {
    return COMMAND_HANDLERS;
  }
}
