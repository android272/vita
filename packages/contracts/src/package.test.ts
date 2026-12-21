import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const packageRoot = dirname(dirname(fileURLToPath(import.meta.url)));

describe('@vita/contracts package boundary', () => {
  it('has no runtime dependencies on the API, the web app, or other packages', () => {
    const manifest = JSON.parse(
      readFileSync(join(packageRoot, 'package.json'), 'utf8'),
    ) as {
      name?: string;
      dependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
    };

    expect(manifest.name).toBe('@vita/contracts');
    expect(manifest.dependencies ?? {}).toEqual({});
    expect(manifest.peerDependencies ?? {}).toEqual({});

    const serialized = JSON.stringify(manifest);
    expect(serialized).not.toMatch(/@vita\/(api|web|core|ui|types|units)/);
    expect(serialized).not.toMatch(/apps\/(api|web)/);

    for (const file of sourceFiles(join(packageRoot, 'src'))) {
      const source = readFileSync(file, 'utf8');
      expect(source, file).not.toMatch(/@vita\/(api|web|core|ui|types|units)/);
      expect(source, file).not.toMatch(/apps\/(api|web)/);
      expect(source, file).not.toMatch(/from ['"]node:/);
      expect(source, file).not.toMatch(/from ['"]fs['"]/);
      expect(source, file).not.toMatch(/\bfetch\s*\(/);
      expect(source, file).not.toMatch(/process\.env/);
    }
  });
});

function sourceFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...sourceFiles(path));
      continue;
    }
    if (
      entry.isFile() &&
      entry.name.endsWith('.ts') &&
      !entry.name.endsWith('.test.ts')
    ) {
      files.push(path);
    }
  }
  return files;
}
