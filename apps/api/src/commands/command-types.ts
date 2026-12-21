import type {
  CommandContext,
  CommandContextPolicy,
  CommandContract,
  JsonObject,
} from '@vita/contracts';
import type { AuthorizationPrincipal } from '../authorization/authorization.service.js';

/**
 * Where the shell is when it offers a command.
 * The dispatcher uses this with `contexts` and `resolveContext`.
 * It is not authorization. The session principal is.
 */
export interface CommandShellContext {
  scope: CommandContext;
  moduleId: string | null;
  route: string | null;
  selectionId: string | null;
}

export interface CommandContextDecision {
  policy: CommandContextPolicy;
  /** Required when `policy` is `unavailable`. */
  explanation?: string;
}

export interface CommandHandlerContext {
  principal: AuthorizationPrincipal;
  command: CommandContract;
  shell: CommandShellContext;
  input: JsonObject;
}

/**
 * Code bound to one manifest `commands` entry.
 * `contract.id` is the handler id. Startup fails when they disagree.
 */
export interface CommandRegistration {
  moduleId: string;
  contract: CommandContract;
  /**
   * Optional. When omitted, the dispatcher uses `contract.contextPolicy`.
   * `unavailable` must include an explanation.
   */
  resolveContext?(
    shell: CommandShellContext,
    principal: AuthorizationPrincipal,
  ): Promise<CommandContextDecision> | CommandContextDecision;
  handle(context: CommandHandlerContext): Promise<JsonObject>;
}

export interface CommandCatalog {
  manifests(): readonly import('@vita/contracts').ModuleManifest[];
  handlers(): readonly CommandRegistration[];
}

export const COMMAND_CATALOG = Symbol('COMMAND_CATALOG');

export const GLOBAL_SHELL: CommandShellContext = {
  scope: 'global',
  moduleId: null,
  route: null,
  selectionId: null,
};

export interface CommandDispatchRequest {
  input: JsonObject;
  confirm: boolean;
  shell: CommandShellContext;
  clientHouseholdId?: string;
}
