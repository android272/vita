import {
  copyJsonObject,
  isJsonValue,
  COMMAND_CONTEXTS,
  type CommandContext,
  type JsonObject,
} from '@vita/contracts';
import { readClientHouseholdId } from '../authorization/client-household.js';
import { isRecord, unknownKeys } from '../platform/platform-http.js';
import { CommandInputError } from './command-errors.js';
import {
  GLOBAL_SHELL,
  type CommandDispatchRequest,
  type CommandShellContext,
} from './command-types.js';

const DISPATCH_KEYS = ['input', 'confirm', 'context', 'householdId'] as const;
const CONTEXT_KEYS = ['scope', 'moduleId', 'route', 'selectionId'] as const;

export function parseCommandDispatch(body: unknown): CommandDispatchRequest {
  if (!isRecord(body)) {
    throw new CommandInputError('Command dispatch must be a JSON object.');
  }
  const extras = unknownKeys(body, DISPATCH_KEYS);
  if (extras.length > 0) {
    throw new CommandInputError(
      `Command dispatch includes fields outside the request: ${extras.join(', ')}.`,
    );
  }
  const input = parseInput(body.input);
  let confirm = false;
  if (Object.hasOwn(body, 'confirm')) {
    if (typeof body.confirm !== 'boolean') {
      throw new CommandInputError('Command confirm must be a boolean.');
    }
    confirm = body.confirm;
  }
  const claim = readClientHouseholdId(body);
  return {
    input,
    confirm,
    shell: parseShell(body.context),
    ...(claim.supplied ? { clientHouseholdId: claim.householdId } : {}),
  };
}

export function parseCommandQuery(value: unknown): string {
  if (value === undefined) {
    return '';
  }
  if (typeof value !== 'string') {
    throw new CommandInputError('Command query must be a string.');
  }
  return value;
}

function parseInput(value: unknown): JsonObject {
  if (value === undefined) {
    return {};
  }
  if (
    !isJsonValue(value) ||
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) {
    throw new CommandInputError('Command input must be a JSON object.');
  }
  return copyJsonObject(value);
}

function parseShell(value: unknown): CommandShellContext {
  if (value === undefined) {
    return GLOBAL_SHELL;
  }
  if (!isRecord(value)) {
    throw new CommandInputError('Command context must be a JSON object.');
  }
  const extras = unknownKeys(value, CONTEXT_KEYS);
  if (extras.length > 0) {
    throw new CommandInputError(
      `Command context includes fields outside the request: ${extras.join(', ')}.`,
    );
  }
  if (!isContextScope(value.scope)) {
    throw new CommandInputError(
      'Command context scope must be global, module, route, or selection.',
    );
  }
  return {
    scope: value.scope,
    moduleId: optionalText(value, 'moduleId'),
    route: optionalText(value, 'route'),
    selectionId: optionalText(value, 'selectionId'),
  };
}

function optionalText(
  value: Record<string, unknown>,
  key: 'moduleId' | 'route' | 'selectionId',
): string | null {
  if (!Object.hasOwn(value, key) || value[key] === null) {
    return null;
  }
  const entry = value[key];
  if (typeof entry !== 'string' || entry.trim() === '') {
    throw new CommandInputError(
      `Command context ${key} must be a non-empty string or null.`,
    );
  }
  return entry.trim();
}

function isContextScope(value: unknown): value is CommandContext {
  return (
    typeof value === 'string' &&
    (COMMAND_CONTEXTS as readonly string[]).includes(value)
  );
}
