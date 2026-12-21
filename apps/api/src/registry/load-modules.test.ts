import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  loadMonorepoModules,
  loadPackageManifests,
  repoRootFromModule,
} from './load-modules.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('loadMonorepoModules', () => {
  it('loads the built-in catalog and skips packages that are not modules', () => {
    const manifests = loadMonorepoModules(repoRootFromModule(import.meta.url));

    expect(manifests.map((manifest) => manifest.id)).toEqual([
      'food-log',
      'meal-planning',
      'pantry',
      'recipes',
      'sample',
      'shopping',
    ]);
    for (const id of [
      'recipes',
      'pantry',
      'meal-planning',
      'shopping',
      'food-log',
    ]) {
      expect(
        manifests.find((manifest) => manifest.id === id)?.defaultEnabled,
      ).toBe(true);
    }
    expect(
      manifests.find((manifest) => manifest.id === 'sample')?.defaultEnabled,
    ).toBe(false);
    expect(manifests.some((manifest) => manifest.id === 'core')).toBe(false);
    expect(
      manifests.find((manifest) => manifest.id === 'recipes'),
    ).toMatchObject({
      name: 'Recipes',
      version: '0.1.0',
      permissions: ['recipes:read', 'recipes:write'],
    });
    expect(
      manifests.find((manifest) => manifest.id === 'sample')?.permissions,
    ).toEqual(['sample:read', 'sample:write']);
  });

  it('adds a workspace package that ships module.json', () => {
    const root = createRepo();
    writeCatalog(root);
    writeManifest(join(root, 'packages', 'notes'), {
      id: 'notes',
      name: 'Notes',
      description: 'Household notes.',
      version: '0.1.0',
    });

    const manifests = loadMonorepoModules(root);

    expect(manifests.map((manifest) => manifest.id)).toContain('notes');
    expect(manifests.map((manifest) => manifest.id)).toContain('recipes');
  });

  it('loads a catalog that does not include every kitchen module', () => {
    const root = createRepo();
    writeCatalog(root, ['sample']);

    expect(loadMonorepoModules(root).map((manifest) => manifest.id)).toEqual([
      'sample',
    ]);
  });

  it('uses a new package manifest defaultEnabled without a core id list', () => {
    const root = createRepo();
    writeCatalog(root, ['sample']);
    writeManifest(join(root, 'packages', 'spice-rack'), {
      id: 'spice-rack',
      name: 'Spice rack',
      description: 'A module added without editing Core.',
      version: '0.1.0',
      defaultEnabled: true,
    });

    const manifests = loadMonorepoModules(root);

    expect(manifests.map((manifest) => manifest.id)).toEqual([
      'sample',
      'spice-rack',
    ]);
    expect(
      manifests.find((manifest) => manifest.id === 'spice-rack')
        ?.defaultEnabled,
    ).toBe(true);
    expect(
      manifests.find((manifest) => manifest.id === 'sample')?.defaultEnabled,
    ).toBe(false);
  });

  it('fails when a package manifest repeats a catalog id', () => {
    const root = createRepo();
    writeCatalog(root);
    writeManifest(join(root, 'packages', 'recipes'), {
      id: 'recipes',
      name: 'Other recipes',
      description: 'Duplicate.',
      version: '0.1.0',
    });

    expect(() => loadMonorepoModules(root)).toThrow(
      /Module recipes is already registered/,
    );
  });

  it('fails when module.json is invalid instead of skipping it', () => {
    const root = createRepo();
    writeCatalog(root);
    const manifestPath = join(root, 'packages', 'notes', 'module.json');
    mkdirSync(join(root, 'packages', 'notes'), { recursive: true });
    writeFileSync(manifestPath, '{', 'utf8');

    expect(() => loadPackageManifests(join(root, 'packages'))).toThrow(
      /Invalid module manifest/,
    );
  });

  it('ignores a package folder that has no module.json', () => {
    const root = createRepo();
    mkdirSync(join(root, 'packages', 'ui'), { recursive: true });

    expect(loadPackageManifests(join(root, 'packages'))).toEqual([]);
  });
});

function createRepo(): string {
  const root = mkdtempSync(join(tmpdir(), 'vita-modules-'));
  tempDirs.push(root);
  writeFileSync(
    join(root, 'pnpm-workspace.yaml'),
    "packages:\n  - 'packages/*'\n",
  );
  mkdirSync(join(root, 'packages'), { recursive: true });
  return root;
}

function writeCatalog(
  root: string,
  ids: readonly string[] = [
    'recipes',
    'pantry',
    'meal-planning',
    'shopping',
    'food-log',
    'sample',
  ],
): void {
  for (const id of ids) {
    writeManifest(join(root, 'apps', 'api', 'modules', id), {
      id,
      name: id,
      description: `${id} module.`,
      version: '0.1.0',
    });
  }
}

function writeManifest(
  directory: string,
  manifest: Record<string, unknown>,
): void {
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(directory, 'module.json'),
    JSON.stringify(manifest),
    'utf8',
  );
}
