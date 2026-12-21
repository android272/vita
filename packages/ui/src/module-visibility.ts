/**
 * Disabled, Locked, and Hidden are different states.
 * Disabled is an administrator switch for the household.
 * Locked and Hidden are that user's Phase 3 privacy settings.
 * Phase 1 does not build a PIN prompt or a private area.
 * A hidden module is not shown as a dimmed disabled row.
 */

export interface ShellRoute {
  id: string;
  path: string;
  label: string;
  aliases: readonly string[];
}

export interface ShellModule {
  id: string;
  name: string;
  description: string;
  icon: string;
  categories: readonly string[];
  aliases: readonly string[];
  enabled: boolean;
  hidden: boolean;
  locked: boolean;
  unlocked: boolean;
  routes?: readonly ShellRoute[];
  settings?: readonly { key: string; description: string }[];
}

export type ShellVisibilityKind = 'shown' | 'disabled' | 'hidden' | 'locked';

export interface ShellVisibility {
  kind: ShellVisibilityKind;
  copy: string;
}

export function shellVisibility(
  module: Pick<
    ShellModule,
    'name' | 'enabled' | 'hidden' | 'locked' | 'unlocked'
  >,
): ShellVisibility {
  if (!module.enabled) {
    return {
      kind: 'disabled',
      copy: `${module.name} is turned off for the household. Its data is still stored.`,
    };
  }
  if (module.hidden) {
    return {
      kind: 'hidden',
      copy: `${module.name} is tucked away for you. It is not turned off for the household, and other members can still open it.`,
    };
  }
  if (module.locked && !module.unlocked) {
    return {
      kind: 'locked',
      copy: `${module.name} is locked for you until you unlock it this session. It is not turned off for the household.`,
    };
  }
  return { kind: 'shown', copy: '' };
}

/** True when the module may appear in nav, the drawer, the switcher, and search. */
export function moduleShownInShell(
  module: Pick<
    ShellModule,
    'name' | 'enabled' | 'hidden' | 'locked' | 'unlocked'
  >,
): boolean {
  return shellVisibility(module).kind === 'shown';
}

export function visibleModules(modules: readonly ShellModule[]): ShellModule[] {
  return modules.filter((module) => moduleShownInShell(module));
}
