import {
  isKebabId,
  isModuleId,
  isModuleScopedName,
  isPermissionId,
  type ModuleManifest,
  type SearchContract,
} from '@vita/contracts';
import { stableJson } from '../platform/stable-json.js';
import { SearchRegistrationError } from './search-errors.js';
import type { SearchProviderRegistration } from './search-types.js';

export interface BoundSearch {
  list(): readonly SearchProviderRegistration[];
  registrations(): readonly SearchProviderRegistration[];
}

/**
 * Match manifest `searchProviders` to providers.
 * A declaration without a provider, or a provider without a declaration, fails.
 * A throw does not publish a partial catalog.
 * Registering the same contract again is one entry.
 */
export function bindSearchProviders(
  manifests: readonly ModuleManifest[],
  providers: readonly SearchProviderRegistration[],
): BoundSearch {
  const problems: string[] = [];
  const providerMap = new Map<string, SearchProviderRegistration>();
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
      problems.push('A search provider is missing an id.');
      continue;
    }
    const existing = providerMap.get(id);
    if (existing !== undefined) {
      if (contractKey(existing.contract) === contractKey(provider.contract)) {
        providerMap.set(id, provider);
        continue;
      }
      problems.push(
        `Search provider ${id} is registered more than once with different contracts.`,
      );
      continue;
    }
    providerMap.set(id, provider);
  }

  const declared = new Map<
    string,
    { moduleId: string; provider: SearchContract }
  >();
  for (const manifest of manifests) {
    for (const provider of manifest.searchProviders) {
      const existing = declared.get(provider.id);
      if (existing !== undefined) {
        problems.push(
          `Search provider ${provider.id} is declared by ${existing.moduleId} and ${manifest.id}.`,
        );
        continue;
      }
      declared.set(provider.id, { moduleId: manifest.id, provider });
    }
  }

  for (const [id, entry] of declared) {
    const provider = providerMap.get(id);
    if (provider === undefined) {
      if (!invalidIds.has(id)) {
        problems.push(
          `Search provider ${id} is declared by ${entry.moduleId} but has no handler.`,
        );
      }
      continue;
    }
    if (provider.moduleId !== entry.moduleId) {
      problems.push(
        `Handler for ${id} is registered by ${provider.moduleId} but declared by ${entry.moduleId}.`,
      );
    }
    pushMismatch(
      problems,
      provider.moduleId,
      provider.contract,
      entry.provider,
    );
  }

  for (const [id, provider] of providerMap) {
    if (!declared.has(id)) {
      problems.push(
        `Handler for ${id} registered by ${provider.moduleId} has no matching searchProviders declaration.`,
      );
    }
  }

  if (problems.length > 0) {
    throw new SearchRegistrationError(
      `Search registration does not match the module manifests:\n${problems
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
  };
}

function validateProvider(provider: SearchProviderRegistration): string | null {
  if (provider === null || typeof provider !== 'object') {
    return 'A search provider must be an object.';
  }
  if (!isModuleId(provider.moduleId)) {
    return `Search provider module id ${JSON.stringify(provider.moduleId)} is not a module id.`;
  }
  const contract = provider.contract;
  if (contract === null || typeof contract !== 'object') {
    return `Search provider for ${provider.moduleId} is missing a contract.`;
  }
  if (
    typeof contract.id !== 'string' ||
    !isModuleScopedName(provider.moduleId, contract.id)
  ) {
    return `Search provider id ${JSON.stringify(contract.id)} must look like "${provider.moduleId}.name".`;
  }
  if (contract.moduleId !== provider.moduleId) {
    return `Handler for ${contract.id} is registered by ${provider.moduleId} but the contract module is ${JSON.stringify(contract.moduleId)}.`;
  }
  if (
    typeof contract.recordType !== 'string' ||
    !isKebabId(contract.recordType)
  ) {
    return `Search provider ${contract.id} recordType must be lowercase kebab-case.`;
  }
  if (!isPermissionId(contract.permission)) {
    return `Search provider ${contract.id} permission ${JSON.stringify(contract.permission)} is not a permission id.`;
  }
  if (!isKebabList(contract.fields)) {
    return `Search provider ${contract.id} fields must be a list of kebab-case names.`;
  }
  if (!isStringList(contract.aliases)) {
    return `Search provider ${contract.id} aliases must be a list of strings.`;
  }
  if (typeof provider.search !== 'function') {
    return `Search provider ${contract.id} must register a search function.`;
  }
  return null;
}

function pushMismatch(
  problems: string[],
  moduleId: string,
  registered: SearchContract,
  declared: SearchContract,
): void {
  const differences: string[] = [];
  if (registered.id !== declared.id) differences.push('id');
  if (registered.moduleId !== declared.moduleId) differences.push('moduleId');
  if (registered.recordType !== declared.recordType)
    differences.push('recordType');
  if (registered.permission !== declared.permission)
    differences.push('permission');
  if (stableJson([...registered.fields]) !== stableJson([...declared.fields])) {
    differences.push('fields');
  }
  if (
    stableJson([...registered.aliases]) !== stableJson([...declared.aliases])
  ) {
    differences.push('aliases');
  }
  if (differences.length === 0) {
    return;
  }
  problems.push(
    `Handler for ${declared.id} registered by ${moduleId} does not match the manifest declaration (${differences.join(', ')}).`,
  );
}

function contractKey(contract: SearchContract): string {
  return stableJson({
    id: contract.id,
    moduleId: contract.moduleId,
    recordType: contract.recordType,
    permission: contract.permission,
    fields: [...contract.fields],
    aliases: [...contract.aliases],
  });
}

function readProviderId(provider: SearchProviderRegistration): string | null {
  if (provider === null || typeof provider !== 'object') {
    return null;
  }
  const id = provider.contract?.id;
  return typeof id === 'string' && id.trim() !== '' ? id : null;
}

function isStringList(value: unknown): value is readonly string[] {
  return (
    Array.isArray(value) && value.every((entry) => typeof entry === 'string')
  );
}

function isKebabList(value: unknown): value is readonly string[] {
  return (
    Array.isArray(value) &&
    value.every((entry) => typeof entry === 'string' && isKebabId(entry))
  );
}
