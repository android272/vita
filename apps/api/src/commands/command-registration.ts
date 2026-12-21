import {
  COMMAND_CONTEXT_POLICIES,
  COMMAND_CONTEXTS,
  isModuleId,
  isModuleScopedName,
  isPermissionId,
  type CommandContract,
  type JsonObject,
  type ModuleManifest,
} from '@vita/contracts';
import {
  compileFieldSchema,
  FieldSchemaError,
  type CompiledFieldSchema,
} from '../platform/field-schema.js';
import { stableJson } from '../platform/stable-json.js';
import { CommandRegistrationError } from './command-errors.js';
import type { CommandRegistration } from './command-types.js';

export interface BoundCommands {
  list(): readonly CommandRegistration[];
  require(id: string): CommandRegistration;
  registrations(): readonly CommandRegistration[];
  schemaFor(id: string): CompiledFieldSchema;
}

/**
 * Match manifest `commands` to registered handlers.
 * A declaration without a handler, or a handler without a declaration, fails.
 * The returned catalog is complete. A throw leaves the caller's previous
 * catalog untouched because this function does not write to it.
 * Registering the same contract again is one entry.
 */
export function bindCommands(
  manifests: readonly ModuleManifest[],
  handlers: readonly CommandRegistration[],
): BoundCommands {
  const problems: string[] = [];
  const handlerMap = new Map<string, CommandRegistration>();
  const schemas = new Map<string, CompiledFieldSchema>();
  const invalidIds = new Set<string>();

  for (const handler of handlers) {
    const id = readHandlerId(handler);
    const problem = validateHandler(handler);
    if (problem !== null) {
      problems.push(problem);
      if (id !== null) {
        invalidIds.add(id);
      }
      continue;
    }
    if (id === null) {
      problems.push('A command handler is missing an id.');
      continue;
    }
    const schema = compileHandlerSchema(handler, problems);
    const existing = handlerMap.get(id);
    if (existing !== undefined) {
      if (contractKey(existing.contract) === contractKey(handler.contract)) {
        handlerMap.set(id, handler);
        if (schema !== null) {
          schemas.set(id, schema);
        }
        continue;
      }
      problems.push(
        `Command ${id} is registered more than once with different contracts.`,
      );
      continue;
    }
    if (schema === null) {
      invalidIds.add(id);
      continue;
    }
    handlerMap.set(id, handler);
    schemas.set(id, schema);
  }

  const declared = new Map<
    string,
    { moduleId: string; command: CommandContract }
  >();
  for (const manifest of manifests) {
    for (const command of manifest.commands) {
      const existing = declared.get(command.id);
      if (existing !== undefined) {
        problems.push(
          `Command ${command.id} is declared by ${existing.moduleId} and ${manifest.id}.`,
        );
        continue;
      }
      declared.set(command.id, { moduleId: manifest.id, command });
    }
  }

  for (const [id, entry] of declared) {
    const handler = handlerMap.get(id);
    if (handler === undefined) {
      if (!invalidIds.has(id)) {
        problems.push(
          `Command ${id} is declared by ${entry.moduleId} but has no handler.`,
        );
      }
      continue;
    }
    if (handler.moduleId !== entry.moduleId) {
      problems.push(
        `Handler for ${id} is registered by ${handler.moduleId} but declared by ${entry.moduleId}.`,
      );
    }
    pushMismatch(problems, handler.moduleId, handler.contract, entry.command);
  }

  for (const [id, handler] of handlerMap) {
    if (!declared.has(id)) {
      problems.push(
        `Handler for ${id} registered by ${handler.moduleId} has no matching commands declaration.`,
      );
    }
  }

  if (problems.length > 0) {
    throw new CommandRegistrationError(
      `Command registration does not match the module manifests:\n${problems
        .map((problem) => `- ${problem}`)
        .join('\n')}`,
    );
  }

  const ordered = [...handlerMap.values()].sort((left, right) =>
    left.contract.id.localeCompare(right.contract.id),
  );

  return {
    list: () => ordered,
    registrations: () => ordered,
    require(id: string) {
      const found = handlerMap.get(id);
      if (found === undefined) {
        throw new CommandRegistrationError(`Command ${id} is not registered.`);
      }
      return found;
    },
    schemaFor(id: string) {
      const schema = schemas.get(id);
      if (schema === undefined) {
        throw new CommandRegistrationError(`Command ${id} is not registered.`);
      }
      return schema;
    },
  };
}

function compileHandlerSchema(
  handler: CommandRegistration,
  problems: string[],
): CompiledFieldSchema | null {
  try {
    return compileFieldSchema(
      handler.contract.input,
      `Command ${handler.contract.id} input`,
    );
  } catch (error: unknown) {
    if (error instanceof FieldSchemaError) {
      problems.push(error.message);
      return null;
    }
    throw error;
  }
}

function validateHandler(handler: CommandRegistration): string | null {
  if (handler === null || typeof handler !== 'object') {
    return 'A command handler must be an object.';
  }
  if (!isModuleId(handler.moduleId)) {
    return `Command handler module id ${JSON.stringify(handler.moduleId)} is not a module id.`;
  }
  const contract = handler.contract;
  if (contract === null || typeof contract !== 'object') {
    return `Command handler for ${handler.moduleId} is missing a contract.`;
  }
  if (
    typeof contract.id !== 'string' ||
    !isModuleScopedName(handler.moduleId, contract.id)
  ) {
    return `Command id ${JSON.stringify(contract.id)} must look like "${handler.moduleId}.name".`;
  }
  if (contract.moduleId !== handler.moduleId) {
    return `Handler for ${contract.id} is registered by ${handler.moduleId} but the contract module is ${JSON.stringify(contract.moduleId)}.`;
  }
  if (!isPermissionId(contract.permission)) {
    return `Command ${contract.id} permission ${JSON.stringify(contract.permission)} is not a permission id.`;
  }
  if (!isNonEmptyString(contract.title)) {
    return `Command ${contract.id} title must be a non-empty string.`;
  }
  if (!isNonEmptyString(contract.description)) {
    return `Command ${contract.id} description must be a non-empty string.`;
  }
  if (!isNonEmptyString(contract.category)) {
    return `Command ${contract.id} category must be a non-empty string.`;
  }
  if (!isStringList(contract.aliases)) {
    return `Command ${contract.id} aliases must be a list of strings.`;
  }
  if (!isContextList(contract.contexts)) {
    return `Command ${contract.id} contexts must list global, module, route, or selection.`;
  }
  if (
    !(COMMAND_CONTEXT_POLICIES as readonly string[]).includes(
      contract.contextPolicy,
    )
  ) {
    return `Command ${contract.id} contextPolicy is not resolve, prompt, or unavailable.`;
  }
  if (typeof contract.confirm !== 'boolean') {
    return `Command ${contract.id} confirm must be a boolean.`;
  }
  if (!isJsonObject(contract.input)) {
    return `Command ${contract.id} input must be a JSON object.`;
  }
  if (typeof handler.handle !== 'function') {
    return `Command ${contract.id} must register a handler function.`;
  }
  if (
    handler.resolveContext !== undefined &&
    typeof handler.resolveContext !== 'function'
  ) {
    return `Command ${contract.id} resolveContext must be a function.`;
  }
  return null;
}

function pushMismatch(
  problems: string[],
  moduleId: string,
  registered: CommandContract,
  declared: CommandContract,
): void {
  const differences = contractDifferences(registered, declared);
  if (differences.length === 0) {
    return;
  }
  problems.push(
    `Handler for ${declared.id} registered by ${moduleId} does not match the manifest declaration (${differences.join(', ')}).`,
  );
}

export function contractDifferences(
  left: CommandContract,
  right: CommandContract,
): string[] {
  const differences: string[] = [];
  if (left.id !== right.id) {
    differences.push('id');
  }
  if (left.title !== right.title) {
    differences.push('title');
  }
  if (left.description !== right.description) {
    differences.push('description');
  }
  if (stableJson([...left.aliases]) !== stableJson([...right.aliases])) {
    differences.push('aliases');
  }
  if (left.moduleId !== right.moduleId) {
    differences.push('moduleId');
  }
  if (left.category !== right.category) {
    differences.push('category');
  }
  if (stableJson([...left.contexts]) !== stableJson([...right.contexts])) {
    differences.push('contexts');
  }
  if (left.permission !== right.permission) {
    differences.push('permission');
  }
  if (stableJson(left.input) !== stableJson(right.input)) {
    differences.push('input');
  }
  if (left.contextPolicy !== right.contextPolicy) {
    differences.push('contextPolicy');
  }
  if (left.confirm !== right.confirm) {
    differences.push('confirm');
  }
  return differences;
}

function contractKey(contract: CommandContract): string {
  return stableJson({
    id: contract.id,
    title: contract.title,
    description: contract.description,
    aliases: [...contract.aliases],
    moduleId: contract.moduleId,
    category: contract.category,
    contexts: [...contract.contexts],
    permission: contract.permission,
    input: contract.input,
    contextPolicy: contract.contextPolicy,
    confirm: contract.confirm,
  });
}

function readHandlerId(handler: CommandRegistration): string | null {
  if (handler === null || typeof handler !== 'object') {
    return null;
  }
  const id = handler.contract?.id;
  return typeof id === 'string' && id.trim() !== '' ? id : null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function isStringList(value: unknown): value is readonly string[] {
  return (
    Array.isArray(value) && value.every((entry) => typeof entry === 'string')
  );
}

function isContextList(value: unknown): value is CommandContract['contexts'] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (entry) =>
        typeof entry === 'string' &&
        (COMMAND_CONTEXTS as readonly string[]).includes(entry),
    ) &&
    new Set(value).size === value.length
  );
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
