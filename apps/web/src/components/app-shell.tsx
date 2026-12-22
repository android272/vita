'use client';

import {
  createApiClient,
  isAbortError,
  type ApiClient,
  type ModuleSummary,
} from '@vita/core';
import {
  AppDrawer,
  AppShellFrame,
  AppSwitcher,
  CommandPalette,
  buildPaletteEntries,
  moduleShownInShell,
  useCommandShortcut,
  visibleModules,
  type NavLinkRenderProps,
  type PaletteCommand,
  type PaletteEntry,
  type PaletteRecord,
  type PaletteSetting,
  type PaletteWidget,
  type ShellDestination,
  type ShellModule,
  type ShellStatus,
} from '@vita/ui';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { moduleLoadErrorMessage } from '../lib/module-load-error';
import {
  formatModuleIdList,
  OPEN_WORKSPACES_KEY,
  parseModuleIdList,
  PINNED_MODULES_KEY,
  RECENT_MODULES_KEY,
} from '../lib/shell-preferences';
import { ModulesContext } from './modules-context';
import { UnsavedWorkProvider, useUnsavedWork } from './unsaved-work';

export interface AppShellProps {
  children: ReactNode;
  apiBaseUrl: string | null;
  configError?: string | null;
  client?: ApiClient;
  /**
   * Signed-in people can open Settings. Members land on Units.
   * Module enablement stays on the admin settings home.
   */
  showSettings?: boolean;
  /** Route for the Settings destination. Defaults to `/settings`. */
  settingsHref?: string;
  /** Appearance and other admin-only palette entries. */
  adminSettings?: boolean;
  headerAside?: ReactNode;
}

interface LoadState {
  modules: ModuleSummary[] | null;
  error: string | null;
  loading: boolean;
}

/**
 * Global shell. Navigation is Home, Apps, Switcher, Search, and Settings.
 * Enabled modules are discovered in the drawer. They are not pinned into the
 * phone bar. Disabled, locked, and hidden stay distinct in `shellVisibility`.
 */
export function AppShell(props: AppShellProps): ReactElement {
  return (
    <UnsavedWorkProvider>
      <AppShellBody {...props} />
    </UnsavedWorkProvider>
  );
}

function AppShellBody({
  children,
  apiBaseUrl,
  configError = null,
  client,
  showSettings = false,
  settingsHref = '/settings',
  adminSettings = false,
  headerAside = null,
}: AppShellProps): ReactElement {
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  const unsaved = useUnsavedWork();
  const abortRef = useRef<AbortController | null>(null);
  const [state, setState] = useState<LoadState>(() =>
    initialLoadState(client, apiBaseUrl, configError),
  );
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [openIds, setOpenIds] = useState<string[]>([]);
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [commands, setCommands] = useState<PaletteCommand[]>([]);
  const [records, setRecords] = useState<PaletteRecord[]>([]);
  const [widgets, setWidgets] = useState<PaletteWidget[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [preferenceError, setPreferenceError] = useState<string | null>(null);

  const load = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    let api: ApiClient;
    try {
      api = resolveApi(client, apiBaseUrl, configError);
    } catch (error: unknown) {
      if (controller.signal.aborted) {
        return;
      }
      setState((current) => ({
        modules: current.modules,
        error: moduleLoadErrorMessage(error),
        loading: false,
      }));
      return;
    }
    setState((current) => ({ ...current, loading: true }));
    try {
      const modules = await api.listModules(controller.signal);
      if (controller.signal.aborted) {
        return;
      }
      setState({ modules, error: null, loading: false });
      const [pinned, recent, open] = await Promise.all([
        api.getSetting(PINNED_MODULES_KEY, controller.signal),
        api.getSetting(RECENT_MODULES_KEY, controller.signal),
        api.getSetting(OPEN_WORKSPACES_KEY, controller.signal),
      ]);
      if (controller.signal.aborted) {
        return;
      }
      setPinnedIds(parseModuleIdList(pinned.value));
      setRecentIds(parseModuleIdList(recent.value));
      setOpenIds(parseModuleIdList(open.value));
      setPreferenceError(null);
    } catch (error: unknown) {
      if (controller.signal.aborted || isAbortError(error)) {
        return;
      }
      setState((current) => ({
        modules: current.modules,
        error: moduleLoadErrorMessage(error),
        loading: false,
      }));
    }
  }, [apiBaseUrl, client, configError]);

  useEffect(() => {
    if (client === undefined && (configError !== null || apiBaseUrl === null)) {
      return;
    }
    void load();
    function onVisibility(): void {
      if (document.visibilityState === 'visible') {
        void load();
      }
    }
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      abortRef.current?.abort();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [apiBaseUrl, client, configError, load, pathname]);

  const shellModules = useMemo(
    () => (state.modules ?? []).map(toShellModule),
    [state.modules],
  );
  const shown = useMemo(() => visibleModules(shellModules), [shellModules]);
  const pinned = useMemo(
    () =>
      pinnedIds
        .map((id) => shown.find((module) => module.id === id))
        .filter((module): module is ShellModule => module !== undefined)
        .map((module) => ({ href: `/${module.id}`, label: module.name })),
    [pinnedIds, shown],
  );

  const openSearch = useCallback(() => {
    setSearchOpen(true);
    setDrawerOpen(false);
    setSwitcherOpen(false);
  }, []);
  useCommandShortcut(openSearch, true);

  useEffect(() => {
    if (!searchOpen) {
      return;
    }
    const api = clientOrNull(client, apiBaseUrl, configError);
    if (api === null) {
      return;
    }
    const controller = new AbortController();
    void api
      .listWidgets(controller.signal)
      .then((listed) => {
        if (!controller.signal.aborted) {
          setWidgets(
            listed.map((widget) => ({
              id: widget.id,
              moduleId: widget.moduleId,
              title: widget.title,
              description: widget.description,
            })),
          );
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setWidgets([]);
        }
      });
    return () => {
      controller.abort();
    };
  }, [apiBaseUrl, client, configError, searchOpen]);

  useEffect(() => {
    if (!searchOpen || query.trim() === '') {
      setCommands([]);
      setRecords([]);
      setSearching(false);
      setSearchError(null);
      return;
    }
    const api = clientOrNull(client, apiBaseUrl, configError);
    if (api === null) {
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    const handle = setTimeout(() => {
      void Promise.all([
        api.matchCommands(query, controller.signal),
        api.searchRecords(query, controller.signal),
      ])
        .then(([matched, found]) => {
          if (controller.signal.aborted) {
            return;
          }
          setCommands(
            matched.map((command) => ({
              id: command.id,
              title: command.title,
              description: command.description,
              moduleId: command.moduleId,
              aliases: command.aliases,
              confirm: command.confirm,
              contextPolicy: command.contextPolicy,
            })),
          );
          setRecords(
            found.hits.map((hit) => ({
              id: hit.id,
              moduleId: hit.moduleId,
              title: hit.title,
              snippet: hit.snippet,
            })),
          );
          setSearchError(null);
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted || isAbortError(error)) {
            return;
          }
          setSearchError(moduleLoadErrorMessage(error));
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setSearching(false);
          }
        });
    }, 200);
    return () => {
      clearTimeout(handle);
      controller.abort();
    };
  }, [apiBaseUrl, client, configError, query, searchOpen]);

  const settings = useMemo(
    () => paletteSettings(shellModules, { showSettings, adminSettings }),
    [adminSettings, shellModules, showSettings],
  );
  const entries = useMemo(
    () =>
      buildPaletteEntries({
        query,
        modules: shellModules,
        commands,
        records,
        widgets,
        settings,
      }),
    [commands, query, records, settings, shellModules, widgets],
  );

  const applyModule = useCallback((module: ModuleSummary) => {
    setState((current) => ({
      ...current,
      modules: replaceModule(current.modules, module),
      error: null,
    }));
  }, []);

  async function persist(
    nextPinned: readonly string[],
    nextRecent: readonly string[],
    nextOpen: readonly string[],
  ): Promise<void> {
    const api = clientOrNull(client, apiBaseUrl, configError);
    if (api === null) {
      return;
    }
    await api.setSetting(PINNED_MODULES_KEY, formatModuleIdList(nextPinned));
    await api.setSetting(RECENT_MODULES_KEY, formatModuleIdList(nextRecent));
    await api.setSetting(OPEN_WORKSPACES_KEY, formatModuleIdList(nextOpen));
  }

  async function go(
    href: string,
    reason: 'switch' | 'navigate',
  ): Promise<void> {
    const allowed = await unsaved.confirmLeave(reason);
    if (!allowed) {
      return;
    }
    const moduleId = moduleIdFromPath(href, shown);
    if (moduleId !== null) {
      const nextRecent = [
        moduleId,
        ...recentIds.filter((id) => id !== moduleId),
      ].slice(0, 8);
      const nextOpen = openIds.includes(moduleId)
        ? openIds
        : [...openIds, moduleId].slice(-12);
      setRecentIds(nextRecent);
      setOpenIds(nextOpen);
      try {
        await persist(pinnedIds, nextRecent, nextOpen);
        setPreferenceError(null);
      } catch (error: unknown) {
        setPreferenceError(moduleLoadErrorMessage(error));
      }
    }
    setDrawerOpen(false);
    setSwitcherOpen(false);
    setSearchOpen(false);
    router.push(href);
  }

  async function activate(destination: ShellDestination): Promise<void> {
    if (destination.id === 'apps') {
      setDrawerOpen(true);
      setSwitcherOpen(false);
      setSearchOpen(false);
      return;
    }
    if (destination.id === 'switcher') {
      setSwitcherOpen(true);
      setDrawerOpen(false);
      setSearchOpen(false);
      return;
    }
    if (destination.id === 'search') {
      openSearch();
      return;
    }
    if (destination.href !== null) {
      await go(destination.href, 'navigate');
    }
  }

  async function togglePin(moduleId: string): Promise<void> {
    const next = pinnedIds.includes(moduleId)
      ? pinnedIds.filter((id) => id !== moduleId)
      : [...pinnedIds, moduleId];
    setPinnedIds(next);
    try {
      await persist(next, recentIds, openIds);
      setPreferenceError(null);
    } catch (error: unknown) {
      setPreferenceError(moduleLoadErrorMessage(error));
    }
  }

  async function closeWorkspace(moduleId: string): Promise<void> {
    const allowed = await unsaved.confirmLeave('close');
    if (!allowed) {
      return;
    }
    const next = openIds.filter((id) => id !== moduleId);
    setOpenIds(next);
    try {
      await persist(pinnedIds, recentIds, next);
    } catch (error: unknown) {
      setPreferenceError(moduleLoadErrorMessage(error));
    }
  }

  async function activateEntry(entry: PaletteEntry): Promise<void> {
    if (entry.commandId !== null) {
      const api = clientOrNull(client, apiBaseUrl, configError);
      if (api === null) {
        return;
      }
      const moduleId = moduleIdFromPath(pathname, shown);
      try {
        const result = await api.dispatchCommand(entry.commandId, {
          confirm: entry.confirm,
          input: {},
          context: {
            scope: moduleId === null ? 'global' : 'module',
            moduleId,
            route: pathname,
            selectionId: null,
          },
        });
        if (result.status === 'prompt' || result.status === 'unavailable') {
          setSearchError(result.explanation);
          return;
        }
        if (result.status === 'confirmation-required') {
          setSearchError(result.explanation);
          return;
        }
      } catch (error: unknown) {
        setSearchError(moduleLoadErrorMessage(error));
        return;
      }
    }
    if (entry.href !== null) {
      await go(entry.href, 'navigate');
    }
  }

  const contextValue = useMemo(
    () => ({
      modules: state.modules,
      errorMessage: state.error,
      loading: state.loading,
      reload: () => {
        void load();
      },
      applyModule,
      client: clientOrNull(client, apiBaseUrl, configError),
    }),
    [
      apiBaseUrl,
      applyModule,
      client,
      configError,
      load,
      state.error,
      state.loading,
      state.modules,
    ],
  );

  const workspaces = openIds
    .map((id) => shown.find((module) => module.id === id))
    .filter((module): module is ShellModule => module !== undefined)
    .map((module) => ({
      moduleId: module.id,
      name: module.name,
      destination: `/${module.id}`,
    }));

  return (
    <ModulesContext.Provider value={contextValue}>
      <AppShellFrame
        currentPath={pathname}
        showSettings={showSettings}
        settingsHref={settingsHref}
        pinned={pinned}
        collapsed={collapsed}
        onToggleCollapsed={() => {
          setCollapsed((current) => !current);
        }}
        onActivate={(destination) => {
          void activate(destination);
        }}
        drawerOpen={drawerOpen}
        switcherOpen={switcherOpen}
        searchOpen={searchOpen}
        status={shellStatus(state, preferenceError)}
        busy={state.loading}
        onRetry={() => {
          if (
            client === undefined &&
            (configError !== null || apiBaseUrl === null)
          ) {
            window.location.reload();
            return;
          }
          void load();
        }}
        linkComponent={ShellLink}
        headerAside={headerAside}
        overlays={
          <>
            <AppDrawer
              open={drawerOpen}
              modules={shellModules}
              recentIds={recentIds}
              pinnedIds={pinnedIds}
              onOpen={(moduleId) => {
                void go(`/${moduleId}`, 'switch');
              }}
              onTogglePin={(moduleId) => {
                void togglePin(moduleId);
              }}
              onClose={() => {
                setDrawerOpen(false);
              }}
              linkComponent={ShellLink}
            />
            <AppSwitcher
              open={switcherOpen}
              workspaces={workspaces}
              onOpen={(moduleId) => {
                void go(`/${moduleId}`, 'switch');
              }}
              onCloseWorkspace={(moduleId) => {
                void closeWorkspace(moduleId);
              }}
              onClose={() => {
                setSwitcherOpen(false);
              }}
              linkComponent={ShellLink}
            />
            <CommandPalette
              open={searchOpen}
              query={query}
              onQueryChange={setQuery}
              entries={entries}
              loading={searching}
              error={searchError}
              onClose={() => {
                setSearchOpen(false);
              }}
              onActivate={(entry) => {
                void activateEntry(entry);
              }}
              onRetry={() => {
                setQuery((current) => current);
              }}
            />
          </>
        }
      >
        {children}
      </AppShellFrame>
    </ModulesContext.Provider>
  );
}

function ShellLink({
  href,
  className,
  children,
  onClick,
  ...rest
}: NavLinkRenderProps): ReactElement {
  return (
    <Link href={href} className={className} onClick={onClick} {...rest}>
      {children}
    </Link>
  );
}

function toShellModule(module: ModuleSummary): ShellModule {
  return {
    id: module.id,
    name: module.name,
    description: module.description,
    icon: module.icon ?? 'box',
    categories: module.categories ?? [],
    aliases: module.aliases ?? [],
    enabled: module.enabled,
    // Phase 1 does not load Locked or Hidden. They stay separate from Disabled.
    hidden: false,
    locked: false,
    unlocked: false,
    routes: module.routes ?? [],
    settings: module.settings?.map((setting) => ({
      key: setting.key,
      description: setting.description,
    })),
  };
}

function paletteSettings(
  modules: readonly ShellModule[],
  options: { showSettings: boolean; adminSettings: boolean },
): PaletteSetting[] {
  const settings: PaletteSetting[] = [];
  if (options.showSettings) {
    settings.push({
      key: 'units',
      title: 'Units',
      description: 'Volume, weight, and length for the household.',
      moduleId: null,
      href: '/settings/units',
    });
  }
  if (options.adminSettings) {
    settings.push({
      key: 'core.theme',
      title: 'Appearance',
      description: 'Light, dark, or match the system.',
      moduleId: null,
      href: '/settings',
    });
  }
  for (const entry of modules) {
    if (!moduleShownInShell(entry)) {
      continue;
    }
    for (const setting of moduleSettings(entry)) {
      settings.push(setting);
    }
  }
  return settings;
}

function moduleSettings(module: ShellModule): PaletteSetting[] {
  return (module.settings ?? []).map((setting) => ({
    key: setting.key,
    title: setting.key,
    description: setting.description,
    moduleId: module.id,
  }));
}

function moduleIdFromPath(
  path: string,
  modules: readonly ShellModule[],
): string | null {
  const segment = path.split('?')[0]?.split('#')[0]?.split('/')[1];
  if (segment === undefined || segment === '') {
    return null;
  }
  const found = modules.find((module) => module.id === segment);
  if (found !== undefined) {
    return found.id;
  }
  const byRoute = modules.find((module) =>
    (module.routes ?? []).some((route) => {
      const routeSegment = route.path.split('/')[1];
      return routeSegment === segment;
    }),
  );
  return byRoute === undefined ? null : byRoute.id;
}

function initialLoadState(
  client: ApiClient | undefined,
  apiBaseUrl: string | null,
  configError: string | null,
): LoadState {
  if (client !== undefined) {
    return { modules: null, error: null, loading: true };
  }
  if (configError !== null || apiBaseUrl === null) {
    return {
      modules: null,
      error: configError ?? 'API base URL is not configured.',
      loading: false,
    };
  }
  return { modules: null, error: null, loading: true };
}

function resolveApi(
  client: ApiClient | undefined,
  apiBaseUrl: string | null,
  configError: string | null,
): ApiClient {
  const api = clientOrNull(client, apiBaseUrl, configError);
  if (api === null) {
    throw new Error(configError ?? 'API base URL is not configured.');
  }
  return api;
}

function clientOrNull(
  client: ApiClient | undefined,
  apiBaseUrl: string | null,
  configError: string | null,
): ApiClient | null {
  if (client !== undefined) {
    return client;
  }
  if (configError !== null || apiBaseUrl === null || apiBaseUrl.trim() === '') {
    return null;
  }
  return createApiClient({ baseUrl: apiBaseUrl });
}

function replaceModule(
  modules: readonly ModuleSummary[] | null,
  module: ModuleSummary,
): ModuleSummary[] {
  if (modules === null) {
    return [module];
  }
  let found = false;
  const next = modules.map((current) => {
    if (current.id !== module.id) {
      return current;
    }
    found = true;
    return module;
  });
  if (!found) {
    next.push(module);
  }
  return next;
}

function shellStatus(
  state: LoadState,
  preferenceError: string | null,
): ShellStatus {
  if (state.modules === null) {
    if (state.error !== null && !state.loading) {
      return { kind: 'error', message: state.error };
    }
    return { kind: 'loading' };
  }
  if (state.error !== null && !state.loading) {
    return { kind: 'refresh-error', message: state.error };
  }
  if (preferenceError !== null) {
    return { kind: 'refresh-error', message: preferenceError };
  }
  if (!state.modules.some((module) => module.enabled)) {
    return { kind: 'empty' };
  }
  return { kind: 'ready' };
}
