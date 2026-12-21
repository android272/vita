import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseModuleManifest, type ModuleManifest } from '@vita/contracts';

let cached: ModuleManifest | undefined;

/** The sample manifest on disk. Handlers bind these declarations, not a second copy. */
export function sampleManifest(): ModuleManifest {
  if (cached !== undefined) {
    return cached;
  }
  const path = join(
    dirname(fileURLToPath(import.meta.url)),
    '../../../modules/sample/module.json',
  );
  const raw: unknown = JSON.parse(readFileSync(path, 'utf8'));
  cached = parseModuleManifest(raw, 'sample');
  return cached;
}
