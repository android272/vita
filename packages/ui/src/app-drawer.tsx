import { useMemo, useState, type ReactElement } from 'react';
import { classes } from './classes.js';
import { moduleShownInShell, type ShellModule } from './module-visibility.js';
import { Overlay } from './overlay.js';
import { VitaIcon } from './vita-icon.js';
import type { NavLinkComponent, NavLinkRenderProps } from './module-nav.js';

export interface AppDrawerProps {
  open: boolean;
  modules: readonly ShellModule[];
  recentIds: readonly string[];
  pinnedIds: readonly string[];
  onOpen: (moduleId: string) => void;
  onTogglePin: (moduleId: string) => void;
  onClose: () => void;
  linkComponent?: NavLinkComponent;
}

interface DrawerGroup {
  id: string;
  label: string;
  modules: ShellModule[];
}

/**
 * Discovery for enabled modules the person may see.
 * Recent history and pins are separate lists. Categories may overlap.
 */
export function AppDrawer({
  open,
  modules,
  recentIds,
  pinnedIds,
  onOpen,
  onTogglePin,
  onClose,
  linkComponent,
}: AppDrawerProps): ReactElement | null {
  const [query, setQuery] = useState('');
  const visible = useMemo(
    () => modules.filter((module) => moduleShownInShell(module)),
    [modules],
  );
  const filtered = useMemo(
    () => visible.filter((module) => moduleMatches(module, query)),
    [query, visible],
  );
  const byId = useMemo(() => {
    const map = new Map<string, ShellModule>();
    for (const module of filtered) {
      map.set(module.id, module);
    }
    return map;
  }, [filtered]);
  const recent = idsInOrder(recentIds, byId);
  const pinned = idsInOrder(pinnedIds, byId);
  const groups = groupByCategory(filtered);
  const LinkComponent = linkComponent ?? DefaultLink;

  return (
    <Overlay open={open} title="Apps" onClose={onClose}>
      <label className="block text-sm font-medium" htmlFor="app-drawer-search">
        Search apps
      </label>
      <input
        id="app-drawer-search"
        data-autofocus
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
        }}
        placeholder="Name, alias, or description"
        className="mt-1 min-h-12 w-full rounded-lg border border-line bg-background px-3"
      />
      {filtered.length === 0 ? (
        <p className="mt-4 text-muted" role="status">
          {visible.length === 0
            ? 'No apps are available.'
            : 'No apps match that search.'}
        </p>
      ) : (
        <div className="mt-4 flex flex-col gap-6">
          <ModuleList
            heading="Recent"
            modules={recent}
            pinnedIds={pinnedIds}
            LinkComponent={LinkComponent}
            onOpen={onOpen}
            onTogglePin={onTogglePin}
          />
          <ModuleList
            heading="Pinned"
            modules={pinned}
            pinnedIds={pinnedIds}
            LinkComponent={LinkComponent}
            onOpen={onOpen}
            onTogglePin={onTogglePin}
          />
          {groups.map((group) => (
            <ModuleList
              key={group.id}
              heading={group.label}
              modules={group.modules}
              pinnedIds={pinnedIds}
              LinkComponent={LinkComponent}
              onOpen={onOpen}
              onTogglePin={onTogglePin}
            />
          ))}
        </div>
      )}
    </Overlay>
  );
}

export function moduleMatches(module: ShellModule, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (needle === '') {
    return true;
  }
  const haystack = [module.name, module.description, ...module.aliases]
    .join('\n')
    .toLowerCase();
  return haystack.includes(needle);
}

export function groupByCategory(
  modules: readonly ShellModule[],
): DrawerGroup[] {
  const groups = new Map<string, ShellModule[]>();
  for (const module of modules) {
    const categories =
      module.categories.length === 0 ? ['other'] : module.categories;
    for (const category of categories) {
      const list = groups.get(category) ?? [];
      list.push(module);
      groups.set(category, list);
    }
  }
  return [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([id, entries]) => ({
      id,
      label: categoryLabel(id),
      modules: entries,
    }));
}

function categoryLabel(id: string): string {
  if (id === 'other') {
    return 'Other';
  }
  return id
    .split('-')
    .map((part) => part.slice(0, 1).toUpperCase() + part.slice(1))
    .join(' ');
}

function idsInOrder(
  ids: readonly string[],
  byId: ReadonlyMap<string, ShellModule>,
): ShellModule[] {
  const modules: ShellModule[] = [];
  for (const id of ids) {
    const module = byId.get(id);
    if (module !== undefined) {
      modules.push(module);
    }
  }
  return modules;
}

function ModuleList({
  heading,
  modules,
  pinnedIds,
  LinkComponent,
  onOpen,
  onTogglePin,
}: {
  heading: string;
  modules: readonly ShellModule[];
  pinnedIds: readonly string[];
  LinkComponent: NavLinkComponent;
  onOpen: (moduleId: string) => void;
  onTogglePin: (moduleId: string) => void;
}): ReactElement | null {
  if (modules.length === 0) {
    return null;
  }
  return (
    <section aria-label={heading}>
      <h3 className="text-sm font-semibold text-muted">{heading}</h3>
      <ul className="mt-2 flex flex-col gap-1">
        {modules.map((module) => {
          const pinned = pinnedIds.includes(module.id);
          return (
            <li key={`${heading}-${module.id}`} className="flex gap-1">
              <LinkComponent
                href={`/${module.id}`}
                className="flex min-h-12 min-w-12 flex-1 items-center gap-3 rounded-lg px-3 text-left"
                onClick={(event) => {
                  event.preventDefault();
                  onOpen(module.id);
                }}
              >
                <VitaIcon name={module.icon} />
                <span>
                  <span className="block font-medium">{module.name}</span>
                  <span className="block text-sm text-muted">
                    {module.description}
                  </span>
                </span>
              </LinkComponent>
              <button
                type="button"
                className={classes(
                  'inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg',
                  pinned ? 'bg-foreground/10' : '',
                )}
                aria-pressed={pinned}
                onClick={() => {
                  onTogglePin(module.id);
                }}
              >
                <VitaIcon name={pinned ? 'pin-off' : 'pin'} />
                <span className="sr-only">
                  {pinned ? `Unpin ${module.name}` : `Pin ${module.name}`}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function DefaultLink({
  href,
  className,
  children,
  onClick,
}: NavLinkRenderProps): ReactElement {
  return (
    <a href={href} className={className} onClick={onClick}>
      {children}
    </a>
  );
}
