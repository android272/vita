import { moduleShownInShell, type ShellModule } from './module-visibility.js';

export const PALETTE_GROUPS = [
  'apps',
  'destinations',
  'records',
  'commands',
  'settings',
  'widgets',
] as const;

export type PaletteGroupId = (typeof PALETTE_GROUPS)[number];

export interface PaletteEntry {
  id: string;
  group: PaletteGroupId;
  title: string;
  detail: string;
  confirm: boolean;
  unavailableReason: string | null;
  href: string | null;
  commandId: string | null;
  moduleId: string | null;
}

export interface PaletteCommand {
  id: string;
  title: string;
  description: string;
  moduleId: string;
  aliases: readonly string[];
  confirm: boolean;
  contextPolicy: 'resolve' | 'prompt' | 'unavailable';
}

export interface PaletteRecord {
  id: string;
  moduleId: string;
  title: string;
  snippet: string | null;
}

export interface PaletteWidget {
  id: string;
  moduleId: string;
  title: string;
  description: string;
}

export interface PaletteSetting {
  key: string;
  title: string;
  description: string;
  /** Null for a Vita Core setting such as appearance. */
  moduleId: string | null;
  /** Where the palette opens this setting. Defaults to `/settings`. */
  href?: string;
}

export function buildPaletteEntries(input: {
  query: string;
  modules: readonly ShellModule[];
  commands: readonly PaletteCommand[];
  records: readonly PaletteRecord[];
  widgets: readonly PaletteWidget[];
  settings: readonly PaletteSetting[];
}): PaletteEntry[] {
  const modules = input.modules.filter((module) => moduleShownInShell(module));
  const allowed = new Set(modules.map((module) => module.id));
  const needle = input.query.trim().toLowerCase();
  const entries: PaletteEntry[] = [];

  for (const module of modules) {
    if (matches(needle, [module.name, module.description, ...module.aliases])) {
      entries.push({
        id: `app:${module.id}`,
        group: 'apps',
        title: module.name,
        detail: module.description,
        confirm: false,
        unavailableReason: null,
        href: `/${module.id}`,
        commandId: null,
        moduleId: module.id,
      });
    }
    for (const route of module.routes ?? []) {
      if (matches(needle, [route.label, route.path, ...route.aliases])) {
        entries.push({
          id: `destination:${route.id}`,
          group: 'destinations',
          title: route.label,
          detail: route.path,
          confirm: false,
          unavailableReason: null,
          href: route.path.replace(/:[^/]+/g, ''),
          commandId: null,
          moduleId: module.id,
        });
      }
    }
  }

  if (needle === '') {
    return entries;
  }

  for (const command of input.commands) {
    if (!allowed.has(command.moduleId)) {
      continue;
    }
    if (
      !matches(needle, [command.title, command.description, ...command.aliases])
    ) {
      continue;
    }
    entries.push({
      id: `command:${command.id}`,
      group: 'commands',
      title: command.title,
      detail:
        command.contextPolicy === 'prompt'
          ? `${command.description} This command asks for the missing record.`
          : command.contextPolicy === 'unavailable'
            ? `${command.description} This command is not available here.`
            : command.description,
      confirm: command.confirm,
      unavailableReason:
        command.contextPolicy === 'unavailable'
          ? 'This command is not available in the current context.'
          : null,
      href: null,
      commandId: command.id,
      moduleId: command.moduleId,
    });
  }

  for (const record of input.records) {
    if (!allowed.has(record.moduleId)) {
      continue;
    }
    entries.push({
      id: `record:${record.moduleId}:${record.id}`,
      group: 'records',
      title: record.title,
      detail: record.snippet ?? record.moduleId,
      confirm: false,
      unavailableReason: null,
      href: `/${record.moduleId}`,
      commandId: null,
      moduleId: record.moduleId,
    });
  }

  for (const widget of input.widgets) {
    if (!allowed.has(widget.moduleId)) {
      continue;
    }
    if (!matches(needle, [widget.title, widget.description])) {
      continue;
    }
    entries.push({
      id: `widget:${widget.id}`,
      group: 'widgets',
      title: widget.title,
      detail: widget.description,
      confirm: false,
      unavailableReason: null,
      href: '/',
      commandId: null,
      moduleId: widget.moduleId,
    });
  }

  for (const setting of input.settings) {
    if (setting.moduleId !== null && !allowed.has(setting.moduleId)) {
      continue;
    }
    if (!matches(needle, [setting.title, setting.description, setting.key])) {
      continue;
    }
    entries.push({
      id: `setting:${setting.key}`,
      group: 'settings',
      title: setting.title,
      detail: setting.description,
      confirm: false,
      unavailableReason: null,
      href: setting.href ?? '/settings',
      commandId: null,
      moduleId: setting.moduleId,
    });
  }

  return entries;
}

export function paletteGroupLabel(group: PaletteGroupId): string {
  switch (group) {
    case 'apps':
      return 'Apps';
    case 'destinations':
      return 'Destinations';
    case 'records':
      return 'Records';
    case 'commands':
      return 'Commands';
    case 'settings':
      return 'Settings';
    case 'widgets':
      return 'Widgets';
  }
}

function matches(needle: string, fields: readonly string[]): boolean {
  if (needle === '') {
    return true;
  }
  return fields.join('\n').toLowerCase().includes(needle);
}
