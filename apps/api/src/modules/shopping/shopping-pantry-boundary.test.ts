import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const shoppingDir = dirname(fileURLToPath(import.meta.url));

describe('shopping pantry boundary', () => {
  it('does not import Pantry code', () => {
    const offenders: string[] = [];
    for (const file of listTs(shoppingDir)) {
      if (file.endsWith('.test.ts')) {
        continue;
      }
      const text = readFileSync(file, 'utf8');
      if (
        /from ['"].*modules\/pantry/.test(text) ||
        /from ['"].*\/pantry\//.test(text) ||
        /pantry\.prisma/.test(text)
      ) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });
});

function listTs(directory: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) {
      found.push(...listTs(path));
      continue;
    }
    if (path.endsWith('.ts')) {
      found.push(path);
    }
  }
  return found;
}
