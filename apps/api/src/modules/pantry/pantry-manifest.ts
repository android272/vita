import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseModuleManifest, type ModuleManifest } from '@vita/contracts';

let cached: ModuleManifest | undefined;

/** The pantry manifest on disk. Routes and permissions come from this file. */
export function pantryManifest(): ModuleManifest {
  if (cached !== undefined) {
    return cached;
  }
  const path = join(
    dirname(fileURLToPath(import.meta.url)),
    '../../../modules/pantry/module.json',
  );
  const raw: unknown = JSON.parse(readFileSync(path, 'utf8'));
  cached = parseModuleManifest(raw, 'pantry');
  return cached;
}
