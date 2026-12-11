import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ModuleManifest } from '@vita/types';
import { missingCoreKitchenModules } from './core-kitchen.js';
import { InvalidModuleManifestError } from './module-errors.js';
import { parseModuleManifest } from './module-manifest.js';

export function findRepoRoot(startDir: string): string {
  let current = resolve(startDir);
  for (let depth = 0; depth < 12; depth += 1) {
    if (existsSync(join(current, 'pnpm-workspace.yaml'))) {
      return current;
    }
    const parent = dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }
  throw new Error(
    `Could not find the Vita monorepo root from ${startDir}. Expected pnpm-workspace.yaml.`,
  );
}

export function repoRootFromModule(moduleUrl: string): string {
  return findRepoRoot(dirname(fileURLToPath(moduleUrl)));
}

export function loadMonorepoModules(repoRoot: string): ModuleManifest[] {
  return combineManifests([
    loadCatalogManifests(join(repoRoot, 'apps', 'api', 'modules')),
    loadPackageManifests(join(repoRoot, 'packages')),
  ]);
}

export function loadCatalogManifests(catalogDir: string): ModuleManifest[] {
  if (!existsSync(catalogDir)) {
    throw new Error(`Module catalog directory is missing: ${catalogDir}`);
  }

  const entries = readdirSync(catalogDir, { withFileTypes: true }).sort(
    (left, right) => left.name.localeCompare(right.name),
  );
  if (entries.length === 0) {
    throw new Error(`Module catalog directory is empty: ${catalogDir}`);
  }

  const manifests: ModuleManifest[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) {
      throw new Error(
        `Module catalog entry ${entry.name} in ${catalogDir} is not a directory.`,
      );
    }
    const manifestPath = join(catalogDir, entry.name, 'module.json');
    if (!existsSync(manifestPath)) {
      throw new Error(
        `Module folder ${entry.name} has no module.json (${manifestPath}).`,
      );
    }
    const manifest = readModuleManifest(manifestPath);
    if (manifest.id !== entry.name) {
      throw new InvalidModuleManifestError(
        manifestPath,
        `id "${manifest.id}" must match the folder name "${entry.name}".`,
      );
    }
    manifests.push(manifest);
  }
  return manifests;
}

/**
 * A workspace package opts in by adding module.json. Packages without that
 * file are shared libraries, not feature modules.
 */
export function loadPackageManifests(packagesDir: string): ModuleManifest[] {
  if (!existsSync(packagesDir)) {
    throw new Error(`Packages directory is missing: ${packagesDir}`);
  }

  const entries = readdirSync(packagesDir, { withFileTypes: true }).sort(
    (left, right) => left.name.localeCompare(right.name),
  );
  const manifests: ModuleManifest[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === 'node_modules') {
      continue;
    }
    const manifestPath = join(packagesDir, entry.name, 'module.json');
    if (!existsSync(manifestPath)) {
      continue;
    }
    const manifest = readModuleManifest(manifestPath);
    if (manifest.id !== entry.name) {
      throw new InvalidModuleManifestError(
        manifestPath,
        `id "${manifest.id}" must match the package folder "${entry.name}".`,
      );
    }
    manifests.push(manifest);
  }
  return manifests;
}

export function combineManifests(
  groups: readonly (readonly ModuleManifest[])[],
): ModuleManifest[] {
  const byId = new Map<string, ModuleManifest>();
  for (const group of groups) {
    for (const manifest of group) {
      if (byId.has(manifest.id)) {
        throw new Error(`Module ${manifest.id} is already registered.`);
      }
      byId.set(manifest.id, manifest);
    }
  }

  const missing = missingCoreKitchenModules([...byId.values()]);
  if (missing.length > 0) {
    throw new Error(
      `Core kitchen modules are not registered: ${missing.join(', ')}.`,
    );
  }

  return [...byId.values()].sort((left, right) =>
    left.id.localeCompare(right.id),
  );
}

export function readModuleManifest(filePath: string): ModuleManifest {
  let text: string;
  try {
    text = readFileSync(filePath, 'utf8');
  } catch (error: unknown) {
    const detail =
      error instanceof Error ? error.message : 'Could not read the file.';
    throw new InvalidModuleManifestError(filePath, detail);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : 'Invalid JSON.';
    throw new InvalidModuleManifestError(filePath, detail);
  }

  return parseModuleManifest(parsed, filePath);
}
