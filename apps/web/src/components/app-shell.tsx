'use client';

import {
  createApiClient,
  isAbortError,
  type ApiClient,
  type ModuleSummary,
} from '@vita/core';
import {
  AppShellFrame,
  shellNavLinks,
  type NavLink,
  type NavLinkRenderProps,
  type ShellStatus,
} from '@vita/ui';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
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
import { ModulesContext } from './modules-context';

export interface AppShellProps {
  children: ReactNode;
  apiBaseUrl: string | null;
  configError?: string | null;
  /** Tests pass a client. The shell otherwise builds one from apiBaseUrl. */
  client?: ApiClient;
  /** Extra links after the module list. Instance admins get Users and Settings. */
  accountLinks?: readonly NavLink[];
  /** Signed-in account controls, such as the logout button. */
  headerAside?: ReactNode;
}

interface LoadState {
  modules: ModuleSummary[] | null;
  error: string | null;
  loading: boolean;
}

export function AppShell({
  children,
  apiBaseUrl,
  configError = null,
  client,
  accountLinks = [],
  headerAside = null,
}: AppShellProps): ReactElement {
  const pathname = usePathname() ?? '/';
  const abortRef = useRef<AbortController | null>(null);
  const [state, setState] = useState<LoadState>(() =>
    initialLoadState(client, apiBaseUrl, configError),
  );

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

  const applyModule = useCallback((module: ModuleSummary) => {
    setState((current) => ({
      ...current,
      modules: replaceModule(current.modules, module),
      error: null,
    }));
  }, []);

  const links = useMemo(() => {
    const moduleLinks =
      state.modules === null ? shellNavLinks([]) : shellNavLinks(state.modules);
    return [...moduleLinks, ...accountLinks];
  }, [accountLinks, state.modules]);
  const status = shellStatus(state);
  const contextValue = useMemo(
    () => ({
      modules: state.modules,
      errorMessage: state.error,
      loading: state.loading,
      reload: () => {
        void load();
      },
      applyModule,
    }),
    [applyModule, load, state.error, state.loading, state.modules],
  );

  return (
    <ModulesContext.Provider value={contextValue}>
      <AppShellFrame
        currentPath={pathname}
        links={links}
        status={status}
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
  ...rest
}: NavLinkRenderProps): ReactElement {
  return (
    <Link href={href} className={className} {...rest}>
      {children}
    </Link>
  );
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
  if (client !== undefined) {
    return client;
  }
  if (configError !== null) {
    throw new Error(configError);
  }
  if (apiBaseUrl === null || apiBaseUrl.trim() === '') {
    throw new Error('API base URL is not configured.');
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

function shellStatus(state: LoadState): ShellStatus {
  const enabled = state.modules?.some((module) => module.enabled) ?? false;
  if (state.modules === null) {
    if (state.error !== null && !state.loading) {
      return { kind: 'error', message: state.error };
    }
    return { kind: 'loading' };
  }
  if (state.loading) {
    return enabled ? { kind: 'ready' } : { kind: 'empty' };
  }
  if (state.error !== null) {
    return { kind: 'refresh-error', message: state.error };
  }
  if (!enabled) {
    return { kind: 'empty' };
  }
  return { kind: 'ready' };
}
