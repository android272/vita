import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type SchemaChange,
  type SchemaFileEdit,
  normalizeRepoPath,
} from './schema-ownership.js';

const OWNED_SCHEMA_PATH =
  /^(?:apps\/api\/prisma\/schema\/[^/]+\.prisma|apps\/api\/prisma\/schema\.prisma)$/;

/**
 * Schema edits between `base` and HEAD, plus staged, unstaged, and untracked
 * files. `before` is the file at the merge base. `after` is the worktree.
 */
export function collectSchemaChange(
  repoRoot: string,
  base: string,
): SchemaChange {
  const mergeBase = git(repoRoot, ['merge-base', base, 'HEAD']).trim();
  if (mergeBase === '') {
    throw new Error(
      `schema-ownership: merge-base of ${base} and HEAD was empty.`,
    );
  }

  const changed = new Set<string>();
  for (const path of diffPaths(repoRoot, [mergeBase, 'HEAD'])) {
    changed.add(normalizeRepoPath(path));
  }
  for (const path of diffPaths(repoRoot, ['HEAD'])) {
    changed.add(normalizeRepoPath(path));
  }
  for (const path of splitLines(
    git(repoRoot, ['ls-files', '--others', '--exclude-standard']),
  )) {
    changed.add(normalizeRepoPath(path));
  }

  const schemaFiles: SchemaFileEdit[] = [...changed]
    .filter((path) => OWNED_SCHEMA_PATH.test(path))
    .sort((left, right) => left.localeCompare(right))
    .map((path) => ({
      path,
      before: showPath(repoRoot, mergeBase, path),
      after: readWorktree(repoRoot, path),
    }));

  return {
    changedPaths: [...changed].sort((left, right) => left.localeCompare(right)),
    schemaFiles,
  };
}

function diffPaths(repoRoot: string, revisions: string[]): string[] {
  return splitLines(
    git(repoRoot, [
      'diff',
      '--name-only',
      '--no-renames',
      '--diff-filter=ACDMRT',
      ...revisions,
    ]),
  );
}

function showPath(
  repoRoot: string,
  revision: string,
  path: string,
): string | null {
  const result = spawnSync('git', ['show', `${revision}:${path}`], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  if (result.error) {
    throw new Error(
      `schema-ownership: git show failed to start: ${result.error.message}`,
      { cause: result.error },
    );
  }
  if ((result.status ?? 1) === 0) {
    return result.stdout;
  }
  const detail = `${result.stderr}${result.stdout}`;
  if (
    detail.includes('does not exist') ||
    detail.includes('exists on disk, but not in')
  ) {
    return null;
  }
  throw new Error(
    `schema-ownership: git show ${revision}:${path} failed: ${detail.trim()}`,
  );
}

function readWorktree(repoRoot: string, path: string): string | null {
  const absolute = join(repoRoot, path);
  if (!existsSync(absolute)) {
    return null;
  }
  try {
    return readFileSync(absolute, 'utf8');
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`schema-ownership: could not read ${path}: ${detail}`, {
      cause: error,
    });
  }
}

function git(repoRoot: string, args: readonly string[]): string {
  const result = spawnSync('git', [...args], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  if (result.error) {
    throw new Error(
      `schema-ownership: git ${args.join(' ')} failed to start: ${result.error.message}`,
      { cause: result.error },
    );
  }
  if ((result.status ?? 1) !== 0) {
    const detail = (result.stderr || result.stdout).trim();
    throw new Error(
      `schema-ownership: git ${args.join(' ')} failed: ${detail}`,
    );
  }
  return result.stdout;
}

function splitLines(output: string): string[] {
  return output
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}
