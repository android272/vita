import { Injectable } from '@nestjs/common';
import {
  copyJsonObject,
  isJsonValue,
  type CommandContextPolicy,
} from '@vita/contracts';
import type {
  CommandDispatchResponse,
  CommandMatchHit,
  CommandSummary,
} from '@vita/types';
import {
  AuthorizationDeniedError,
  type AuthorizationDecision,
} from '../authorization/authorization-decision.js';
import {
  AuthorizationService,
  type AuthorizationPrincipal,
} from '../authorization/authorization.service.js';
import { parseFieldObject } from '../platform/field-schema.js';
import { bestScore } from '../platform/text-match.js';
import { CommandInputError, CommandNotFoundError } from './command-errors.js';
import { CommandRegistry } from './command-registry.service.js';
import type {
  CommandContextDecision,
  CommandDispatchRequest,
  CommandRegistration,
  CommandShellContext,
} from './command-types.js';

const MAX_QUERY_LENGTH = 200;
const MAX_MATCHES = 50;

const UNAVAILABLE = 'This command is not available in the current context.';
const CONFIRMATION = 'This command needs confirmation before it runs.';

/**
 * Lists, matches, and runs commands.
 * Match never calls a handler. Dispatch checks authorization and validates
 * input before the handler runs.
 */
@Injectable()
export class CommandService {
  constructor(
    private readonly registry: CommandRegistry,
    private readonly authorization: AuthorizationService,
  ) {}

  async list(
    principal: AuthorizationPrincipal,
    clientHouseholdId?: string,
  ): Promise<CommandSummary[]> {
    const visible: CommandSummary[] = [];
    for (const registration of this.registry.list()) {
      const decision = await this.authorize(
        principal,
        registration,
        clientHouseholdId,
      );
      if (!decision.allowed) {
        continue;
      }
      visible.push(toSummary(registration));
    }
    visible.sort((left, right) => {
      const title = left.title.localeCompare(right.title);
      if (title !== 0) {
        return title;
      }
      return left.id.localeCompare(right.id);
    });
    return visible;
  }

  /**
   * Rank commands the caller may run.
   * An empty query lists them. A fuzzy or exact match does not run one.
   */
  async match(
    principal: AuthorizationPrincipal,
    query: string,
    clientHouseholdId?: string,
  ): Promise<CommandMatchHit[]> {
    const trimmed = requireQuery(query, true);
    const visible = await this.list(principal, clientHouseholdId);
    if (trimmed === '') {
      return visible.slice(0, MAX_MATCHES).map((command) => ({
        ...command,
        score: 0,
      }));
    }
    const ranked: CommandMatchHit[] = [];
    for (const command of visible) {
      const score = bestScore(trimmed, [
        command.title,
        command.description,
        command.category,
        command.id,
        ...command.aliases,
      ]);
      if (score <= 0) {
        continue;
      }
      ranked.push({ ...command, score });
    }
    ranked.sort((left, right) => compareHits(left, right));
    return ranked.slice(0, MAX_MATCHES);
  }

  async dispatch(
    principal: AuthorizationPrincipal,
    id: string,
    request: CommandDispatchRequest,
  ): Promise<CommandDispatchResponse> {
    const registration = this.registry.find(id);
    if (registration === undefined) {
      throw new CommandNotFoundError(id);
    }
    const decision = await this.authorize(
      principal,
      registration,
      request.clientHouseholdId,
    );
    if (!decision.allowed) {
      throw new AuthorizationDeniedError(decision);
    }

    const policy = await this.policyFor(registration, request.shell, principal);
    if (policy.policy === 'unavailable') {
      return {
        status: 'unavailable',
        explanation: explanationOf(policy) ?? UNAVAILABLE,
      };
    }

    const parsed = parseFieldObject(
      this.registry.schemaFor(id),
      request.input,
      `Command ${id} input`,
    );
    if (parsed.missing.length > 0) {
      return {
        status: 'prompt',
        missing: parsed.missing,
        explanation: `This command needs ${parsed.missing.join(', ')}.`,
      };
    }
    if (registration.contract.confirm && request.confirm !== true) {
      return { status: 'confirmation-required', explanation: CONFIRMATION };
    }

    const output = await registration.handle({
      principal,
      command: registration.contract,
      shell: request.shell,
      input: parsed.value,
    });
    if (!isJsonValue(output) || output === null || Array.isArray(output)) {
      throw new Error(
        `Command ${id} returned a result that is not a JSON object.`,
      );
    }
    return { status: 'completed', output: copyJsonObject(output) };
  }

  private async policyFor(
    registration: CommandRegistration,
    shell: CommandShellContext,
    principal: AuthorizationPrincipal,
  ): Promise<CommandContextDecision> {
    if (!registration.contract.contexts.includes(shell.scope)) {
      return { policy: 'unavailable', explanation: UNAVAILABLE };
    }
    if (registration.resolveContext === undefined) {
      if (registration.contract.contextPolicy === 'unavailable') {
        return { policy: 'unavailable', explanation: UNAVAILABLE };
      }
      return { policy: registration.contract.contextPolicy };
    }
    const decision = await registration.resolveContext(shell, principal);
    return normalizeDecision(registration.contract.id, decision);
  }

  private authorize(
    principal: AuthorizationPrincipal,
    registration: CommandRegistration,
    clientHouseholdId: string | undefined,
  ): Promise<AuthorizationDecision> {
    return this.authorization.authorizeCommand(principal, {
      moduleId: registration.moduleId,
      permission: registration.contract.permission,
      ...(clientHouseholdId === undefined ? {} : { clientHouseholdId }),
    });
  }
}

function toSummary(registration: CommandRegistration): CommandSummary {
  const command = registration.contract;
  return {
    id: command.id,
    title: command.title,
    description: command.description,
    aliases: [...command.aliases],
    moduleId: command.moduleId,
    category: command.category,
    contexts: [...command.contexts],
    permission: command.permission,
    input: copyJsonObject(command.input),
    contextPolicy: command.contextPolicy,
    confirm: command.confirm,
  };
}

function requireQuery(query: string, allowEmpty: boolean): string {
  if (typeof query !== 'string') {
    throw new CommandInputError('Command query must be a string.');
  }
  const trimmed = query.trim();
  if (!allowEmpty && trimmed === '') {
    throw new CommandInputError('Command query is required.');
  }
  if (trimmed.length > MAX_QUERY_LENGTH) {
    throw new CommandInputError('Command query is too long.');
  }
  return trimmed;
}

function compareHits(left: CommandMatchHit, right: CommandMatchHit): number {
  if (left.score !== right.score) {
    return right.score - left.score;
  }
  const title = left.title.localeCompare(right.title);
  if (title !== 0) {
    return title;
  }
  return left.id.localeCompare(right.id);
}

function normalizeDecision(
  id: string,
  decision: CommandContextDecision,
): CommandContextDecision {
  if (
    decision === null ||
    typeof decision !== 'object' ||
    !isPolicy(decision.policy)
  ) {
    throw new Error(
      `Command ${id} returned a context decision that is not resolve, prompt, or unavailable.`,
    );
  }
  if (decision.policy === 'unavailable') {
    const explanation = explanationOf(decision);
    if (explanation === null) {
      return { policy: 'unavailable', explanation: UNAVAILABLE };
    }
    return { policy: 'unavailable', explanation };
  }
  return { policy: decision.policy };
}

function explanationOf(decision: CommandContextDecision): string | null {
  if (
    typeof decision.explanation !== 'string' ||
    decision.explanation.trim() === ''
  ) {
    return null;
  }
  return decision.explanation.trim();
}

function isPolicy(value: unknown): value is CommandContextPolicy {
  return value === 'resolve' || value === 'prompt' || value === 'unavailable';
}
