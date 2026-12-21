/** User settings the shell reads. Values are comma-separated module ids. */
export const PINNED_MODULES_KEY = 'core.pinnedModules';
export const RECENT_MODULES_KEY = 'core.recentModules';
export const OPEN_WORKSPACES_KEY = 'core.openWorkspaces';

const MODULE_ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

export function parseModuleIdList(value: unknown): string[] {
  if (typeof value !== 'string' || value.trim() === '') {
    return [];
  }
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const part of value.split(',')) {
    if (!MODULE_ID.test(part) || seen.has(part)) {
      continue;
    }
    seen.add(part);
    ids.push(part);
  }
  return ids;
}

export function formatModuleIdList(ids: readonly string[]): string {
  return ids.filter((id) => MODULE_ID.test(id)).join(',');
}
