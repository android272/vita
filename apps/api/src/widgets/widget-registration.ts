import {
  WIDGET_SIZES,
  isLucideIconName,
  isModuleId,
  isModuleScopedName,
  isPermissionId,
  type JsonObject,
  type ModuleManifest,
  type WidgetContract,
} from '@vita/contracts';
import {
  assertComplete,
  compileFieldSchema,
  FieldSchemaError,
  parseFieldObject,
  type CompiledFieldSchema,
} from '../platform/field-schema.js';
import { stableJson } from '../platform/stable-json.js';
import { WidgetRegistrationError } from './widget-errors.js';
import type { WidgetProviderRegistration } from './widget-types.js';

export interface BoundWidgets {
  list(): readonly WidgetProviderRegistration[];
  registrations(): readonly WidgetProviderRegistration[];
  schemaFor(id: string): CompiledFieldSchema;
}

/**
 * Match manifest `widgets` to data providers.
 * A declaration without a provider, or a provider without a declaration, fails.
 * A throw does not publish a partial catalog.
 * Registering the same contract again is one entry.
 */
export function bindWidgets(
  manifests: readonly ModuleManifest[],
  providers: readonly WidgetProviderRegistration[],
): BoundWidgets {
  const problems: string[] = [];
  const providerMap = new Map<string, WidgetProviderRegistration>();
  const schemas = new Map<string, CompiledFieldSchema>();
  const invalidIds = new Set<string>();

  for (const provider of providers) {
    const id = readProviderId(provider);
    const problem = validateProvider(provider);
    if (problem !== null) {
      problems.push(problem);
      if (id !== null) {
        invalidIds.add(id);
      }
      continue;
    }
    if (id === null) {
      problems.push('A widget provider is missing an id.');
      continue;
    }
    const schema = compileProviderSchema(provider, problems);
    if (schema === null) {
      invalidIds.add(id);
      continue;
    }
    const existing = providerMap.get(id);
    if (existing !== undefined) {
      if (contractKey(existing.contract) === contractKey(provider.contract)) {
        providerMap.set(id, provider);
        schemas.set(id, schema);
        continue;
      }
      problems.push(
        `Widget ${id} is registered more than once with different contracts.`,
      );
      continue;
    }
    providerMap.set(id, provider);
    schemas.set(id, schema);
  }

  const declared = new Map<
    string,
    { moduleId: string; widget: WidgetContract }
  >();
  for (const manifest of manifests) {
    for (const widget of manifest.widgets) {
      const existing = declared.get(widget.id);
      if (existing !== undefined) {
        problems.push(
          `Widget ${widget.id} is declared by ${existing.moduleId} and ${manifest.id}.`,
        );
        continue;
      }
      declared.set(widget.id, { moduleId: manifest.id, widget });
    }
  }

  for (const [id, entry] of declared) {
    const provider = providerMap.get(id);
    if (provider === undefined) {
      if (!invalidIds.has(id)) {
        problems.push(
          `Widget ${id} is declared by ${entry.moduleId} but has no handler.`,
        );
      }
      continue;
    }
    if (provider.moduleId !== entry.moduleId) {
      problems.push(
        `Handler for ${id} is registered by ${provider.moduleId} but declared by ${entry.moduleId}.`,
      );
    }
    pushMismatch(problems, provider.moduleId, provider.contract, entry.widget);
  }

  for (const [id, provider] of providerMap) {
    if (!declared.has(id)) {
      problems.push(
        `Handler for ${id} registered by ${provider.moduleId} has no matching widgets declaration.`,
      );
    }
  }

  if (problems.length > 0) {
    throw new WidgetRegistrationError(
      `Widget registration does not match the module manifests:\n${problems
        .map((problem) => `- ${problem}`)
        .join('\n')}`,
    );
  }

  const ordered = [...providerMap.values()].sort((left, right) =>
    left.contract.id.localeCompare(right.contract.id),
  );

  return {
    list: () => ordered,
    registrations: () => ordered,
    schemaFor(id: string) {
      const schema = schemas.get(id);
      if (schema === undefined) {
        throw new WidgetRegistrationError(`Widget ${id} is not registered.`);
      }
      return schema;
    },
  };
}

function compileProviderSchema(
  provider: WidgetProviderRegistration,
  problems: string[],
): CompiledFieldSchema | null {
  const label = `Widget ${provider.contract.id} configSchema`;
  try {
    const schema = compileFieldSchema(provider.contract.configSchema, label);
    assertComplete(
      parseFieldObject(schema, provider.contract.defaultConfig, label),
      `${label} defaultConfig`,
    );
    return schema;
  } catch (error: unknown) {
    if (error instanceof FieldSchemaError) {
      problems.push(error.message);
      return null;
    }
    throw error;
  }
}

function validateProvider(provider: WidgetProviderRegistration): string | null {
  if (provider === null || typeof provider !== 'object') {
    return 'A widget provider must be an object.';
  }
  if (!isModuleId(provider.moduleId)) {
    return `Widget provider module id ${JSON.stringify(provider.moduleId)} is not a module id.`;
  }
  const contract = provider.contract;
  if (contract === null || typeof contract !== 'object') {
    return `Widget provider for ${provider.moduleId} is missing a contract.`;
  }
  if (
    typeof contract.id !== 'string' ||
    !isModuleScopedName(provider.moduleId, contract.id)
  ) {
    return `Widget id ${JSON.stringify(contract.id)} must look like "${provider.moduleId}.name".`;
  }
  if (
    !isNonEmptyString(contract.title) ||
    !isNonEmptyString(contract.description)
  ) {
    return `Widget ${contract.id} title and description must be non-empty strings.`;
  }
  if (typeof contract.icon !== 'string' || !isLucideIconName(contract.icon)) {
    return `Widget ${contract.id} icon must be a Lucide icon name in kebab-case.`;
  }
  if (!isSizeList(contract.sizes)) {
    return `Widget ${contract.id} sizes must list sm, md, or lg.`;
  }
  if (
    !isJsonObject(contract.configSchema) ||
    !isJsonObject(contract.defaultConfig)
  ) {
    return `Widget ${contract.id} configSchema and defaultConfig must be JSON objects.`;
  }
  if (!Number.isInteger(contract.configVersion) || contract.configVersion < 1) {
    return `Widget ${contract.id} configVersion must be an integer greater than or equal to 1.`;
  }
  if (!isPermissionId(contract.permission)) {
    return `Widget ${contract.id} permission ${JSON.stringify(contract.permission)} is not a permission id.`;
  }
  if (typeof provider.provide !== 'function') {
    return `Widget ${contract.id} must register a data provider function.`;
  }
  return null;
}

function pushMismatch(
  problems: string[],
  moduleId: string,
  registered: WidgetContract,
  declared: WidgetContract,
): void {
  const differences = widgetDifferences(registered, declared);
  if (differences.length === 0) {
    return;
  }
  problems.push(
    `Handler for ${declared.id} registered by ${moduleId} does not match the manifest declaration (${differences.join(', ')}).`,
  );
}

function widgetDifferences(
  left: WidgetContract,
  right: WidgetContract,
): string[] {
  const differences: string[] = [];
  if (left.id !== right.id) differences.push('id');
  if (left.title !== right.title) differences.push('title');
  if (left.description !== right.description) differences.push('description');
  if (left.icon !== right.icon) differences.push('icon');
  if (stableJson([...left.sizes]) !== stableJson([...right.sizes])) {
    differences.push('sizes');
  }
  if (stableJson(left.configSchema) !== stableJson(right.configSchema)) {
    differences.push('configSchema');
  }
  if (stableJson(left.defaultConfig) !== stableJson(right.defaultConfig)) {
    differences.push('defaultConfig');
  }
  if (left.configVersion !== right.configVersion)
    differences.push('configVersion');
  if (left.permission !== right.permission) differences.push('permission');
  return differences;
}

function contractKey(contract: WidgetContract): string {
  return stableJson({
    id: contract.id,
    title: contract.title,
    description: contract.description,
    icon: contract.icon,
    sizes: [...contract.sizes],
    configSchema: contract.configSchema,
    defaultConfig: contract.defaultConfig,
    configVersion: contract.configVersion,
    permission: contract.permission,
  });
}

function readProviderId(provider: WidgetProviderRegistration): string | null {
  if (provider === null || typeof provider !== 'object') {
    return null;
  }
  const id = provider.contract?.id;
  return typeof id === 'string' && id.trim() !== '' ? id : null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSizeList(value: unknown): value is WidgetContract['sizes'] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (entry) =>
        typeof entry === 'string' &&
        (WIDGET_SIZES as readonly string[]).includes(entry),
    ) &&
    new Set(value).size === value.length
  );
}
