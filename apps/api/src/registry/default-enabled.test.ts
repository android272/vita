import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadCatalogManifests, repoRootFromModule } from './load-modules.js';
import { MemoryInstanceModuleStore } from './memory-instance-module.store.js';
import { ModuleRegistryService } from './module-registry.service.js';

const registryDir = dirname(fileURLToPath(import.meta.url));
const fixtureDir = join(registryDir, 'fixtures', 'declarative-catalog');

describe('declarative defaultEnabled', () => {
  it('enables a fixture module from its own manifest without a Core edit', async () => {
    const manifests = loadCatalogManifests(fixtureDir);
    expect(manifests.map((manifest) => manifest.id)).toEqual([
      'field-notes',
      'spice-rack',
    ]);

    const registry = new ModuleRegistryService(new MemoryInstanceModuleStore());
    await registry.load(manifests);
    const modules = await registry.list();

    expect(modules.find((module) => module.id === 'spice-rack')?.enabled).toBe(
      true,
    );
    expect(modules.find((module) => module.id === 'field-notes')?.enabled).toBe(
      false,
    );
  });

  it('keeps an existing InstanceModule row ahead of defaultEnabled on restart', async () => {
    const manifests = loadCatalogManifests(fixtureDir);
    const store = new MemoryInstanceModuleStore();
    await store.insert('spice-rack', false);
    await store.insert('field-notes', true);

    const first = new ModuleRegistryService(store);
    await first.load(manifests);
    const restarted = new ModuleRegistryService(store);
    await restarted.load(manifests);
    const modules = await restarted.list();

    expect(modules.find((module) => module.id === 'spice-rack')?.enabled).toBe(
      false,
    );
    expect(modules.find((module) => module.id === 'field-notes')?.enabled).toBe(
      true,
    );
  });

  it('does not keep a hardcoded module-id list in Core', () => {
    expect(existsSync(join(registryDir, 'core-kitchen.ts'))).toBe(false);

    const removedList = ['CORE', 'KITCHEN', 'MODULE', 'IDS'].join('_');
    const repoRoot = repoRootFromModule(import.meta.url);
    const files = sourceFiles([
      join(repoRoot, 'apps'),
      join(repoRoot, 'packages'),
      join(repoRoot, 'docs'),
      join(repoRoot, '.cursor'),
      join(repoRoot, 'AGENTS.md'),
      join(repoRoot, 'README.md'),
      join(repoRoot, 'DESIGN.md'),
    ]);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      expect(source, file).not.toContain(removedList);
    }

    const registrySources = sourceFiles([registryDir]).filter(
      (file) => !file.includes(`${join('registry', 'fixtures')}`),
    );
    for (const file of registrySources) {
      const source = readFileSync(file, 'utf8');
      expect(source, file).not.toContain('spice-rack');
      expect(source, file).not.toContain('field-notes');
    }
  });
});

function sourceFiles(paths: readonly string[]): string[] {
  const files: string[] = [];
  for (const path of paths) {
    collect(path, files);
  }
  return files;
}

function collect(path: string, files: string[]): void {
  if (!existsSync(path)) {
    return;
  }
  const stat = statSync(path);
  if (stat.isFile()) {
    if (isScannedFile(path)) {
      files.push(path);
    }
    return;
  }
  if (!stat.isDirectory()) {
    return;
  }
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    if (
      entry.name === 'node_modules' ||
      entry.name === 'dist' ||
      entry.name === '.next' ||
      entry.name === 'coverage' ||
      entry.name === 'fixtures'
    ) {
      continue;
    }
    collect(join(path, entry.name), files);
  }
}

function isScannedFile(path: string): boolean {
  if (path.endsWith('.test.ts') || path.endsWith('.spec.ts')) {
    return false;
  }
  return (
    path.endsWith('.ts') ||
    path.endsWith('.tsx') ||
    path.endsWith('.md') ||
    path.endsWith('.json')
  );
}
