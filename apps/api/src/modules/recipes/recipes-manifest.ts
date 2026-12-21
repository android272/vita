import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseModuleManifest, type ModuleManifest } from '@vita/contracts';

let cached: ModuleManifest | undefined;

/** The recipes manifest on disk. Routes and permissions come from this file. */
export function recipesManifest(): ModuleManifest {
  if (cached !== undefined) {
    return cached;
  }
  const path = join(
    dirname(fileURLToPath(import.meta.url)),
    '../../../modules/recipes/module.json',
  );
  const raw: unknown = JSON.parse(readFileSync(path, 'utf8'));
  cached = parseModuleManifest(raw, 'recipes');
  return cached;
}
