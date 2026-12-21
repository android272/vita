import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectSchemaChange } from './schema-ownership-git.js';
import {
  lintChange,
  lintRepository,
  type OwnershipViolation,
} from './schema-ownership.js';

/**
 * Check schema ownership for the repository.
 * Usage: schema-ownership-cli [--base <git-ref>]
 * Without --base, only the current tree is checked.
 */
function main(): void {
  try {
    const base = parseOwnershipArgs(process.argv.slice(2));
    const repoRoot = findRepoRoot(dirname(fileURLToPath(import.meta.url)));
    const violations: OwnershipViolation[] = lintRepository(repoRoot);
    if (base === null) {
      process.stdout.write(
        'schema-ownership: checked the schema folder and migration layout. Diff ownership was not compared because --base was not set.\n',
      );
    } else {
      violations.push(...lintChange(collectSchemaChange(repoRoot, base)));
    }
    if (violations.length > 0) {
      for (const violation of violations) {
        process.stderr.write(`schema-ownership: ${violation.message}\n`);
      }
      process.exitCode = 1;
      return;
    }
    process.stdout.write('schema-ownership: ok\n');
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    process.stderr.write(`${detail}\n`);
    process.exitCode = 1;
  }
}

/** Git ref for the diff check, or null when the caller only wants the tree check. */
export function parseOwnershipArgs(argv: readonly string[]): string | null {
  const args = argv.filter((argument) => argument !== '--');
  const unexpected = args.filter((argument, index) => {
    if (argument === '--base') {
      return false;
    }
    return !(index > 0 && args[index - 1] === '--base');
  });
  if (unexpected.length > 0) {
    throw new Error(
      `schema-ownership: unknown argument ${unexpected.join(' ')}. Usage: schema-ownership [--base <git-ref>]`,
    );
  }
  const index = args.indexOf('--base');
  if (index === -1) {
    return null;
  }
  const value = args[index + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new Error(
      'schema-ownership: --base requires a git ref, for example origin/main.',
    );
  }
  return value;
}

function findRepoRoot(start: string): string {
  let current = start;
  for (let attempt = 0; attempt < 8; attempt += 1) {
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
    `schema-ownership: could not find the repository root from ${start}.`,
  );
}

const entry = process.argv[1];
if (entry !== undefined && resolve(entry) === fileURLToPath(import.meta.url)) {
  main();
}
