'use client';

import {
  ApiClientError,
  createApiClient,
  isAbortError,
  type ApiClient,
  type AuthProfile,
} from '@vita/core';
import { ErrorState, LoadingState, ThemeToggle } from '@vita/ui';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { apiErrorMessage } from '../lib/api-error-message';
import { redirectFor, type GateKind } from '../lib/auth-routes';
import { AppShell } from './app-shell';
import { secondaryButtonClassName } from './form-controls';
import { GuestFrame } from './guest-frame';
import { ThemePreference } from './theme-preference';
import { VitaContext, type VitaContextValue } from './vita-context';

export interface AuthGateProps {
  children: ReactNode;
  apiBaseUrl: string | null;
  configError?: string | null;
  /** Tests pass a client. The gate otherwise builds one from apiBaseUrl. */
  client?: ApiClient;
}

type GatePhase =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'needs-setup' }
  | { kind: 'anonymous' }
  | { kind: 'signed-in'; profile: AuthProfile };

export function AuthGate({
  children,
  apiBaseUrl,
  configError = null,
  client: clientProp,
}: AuthGateProps): ReactElement {
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  const resolved = useMemo(
    () => resolveClient(clientProp, apiBaseUrl, configError),
    [apiBaseUrl, clientProp, configError],
  );
  const [phase, setPhase] = useState<GatePhase>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [pendingPath, setPendingPath] = useState<string | null>(null);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  useEffect(() => {
    const api = resolved.client;
    if (api === null) {
      return;
    }
    const controller = new AbortController();
    void loadSession(api, controller.signal, setPhase);
    return () => {
      controller.abort();
    };
  }, [attempt, resolved.client]);

  const signIn = useCallback((profile: AuthProfile, nextPath: string) => {
    setLogoutError(null);
    setPendingPath(nextPath);
    setPhase({ kind: 'signed-in', profile });
  }, []);

  const refreshProfile = useCallback(async () => {
    const api = resolved.client;
    if (api === null) {
      return;
    }
    try {
      const profile = await api.me();
      if (!profile.user.active) {
        setPhase({ kind: 'anonymous' });
        return;
      }
      setPhase({ kind: 'signed-in', profile });
    } catch (error: unknown) {
      if (isAbortError(error)) {
        return;
      }
      if (error instanceof ApiClientError && error.status === 401) {
        setPhase({ kind: 'anonymous' });
        return;
      }
      setPhase({
        kind: 'error',
        message: apiErrorMessage(
          error,
          'Could not refresh the signed-in account.',
        ),
      });
    }
  }, [resolved.client]);

  const logout = useCallback(async () => {
    const api = resolved.client;
    if (api === null) {
      return;
    }
    setLogoutError(null);
    try {
      await api.logout();
    } catch (error: unknown) {
      if (isAbortError(error)) {
        return;
      }
      setLogoutError(apiErrorMessage(error, 'Could not log out.'));
      return;
    }
    setPhase({ kind: 'anonymous' });
  }, [resolved.client]);

  const continueAfterSetup = useCallback(() => {
    setPhase({ kind: 'anonymous' });
  }, []);

  if (pendingPath !== null && pathOf(pendingPath) === pathOf(pathname)) {
    setPendingPath(null);
  }

  const kind = gateKind(phase);
  const requestedPath =
    pendingPath !== null && pathOf(pendingPath) !== pathOf(pathname)
      ? pendingPath
      : null;
  const destination =
    requestedPath ?? (kind === null ? null : redirectFor(kind, pathname));

  useEffect(() => {
    if (destination !== null && pathOf(destination) !== pathOf(pathname)) {
      router.replace(destination);
    }
  }, [destination, pathname, router]);

  if (resolved.client === null) {
    return (
      <ThemePreference client={null} active={false}>
        <AppShell apiBaseUrl={null} configError={resolved.error}>
          {children}
        </AppShell>
      </ThemePreference>
    );
  }

  const contextValue: VitaContextValue = {
    client: resolved.client,
    profile: phase.kind === 'signed-in' ? phase.profile : null,
    signIn,
    refreshProfile,
    logout,
    continueAfterSetup,
  };

  let body: ReactNode;
  if (phase.kind === 'loading') {
    body = (
      <GuestFrame>
        <LoadingState label="Checking this Vita server" />
      </GuestFrame>
    );
  } else if (phase.kind === 'error') {
    body = (
      <GuestFrame>
        <ErrorState
          title="Could not open Vita"
          message={phase.message}
          onRetry={() => {
            setAttempt((current) => current + 1);
          }}
        />
      </GuestFrame>
    );
  } else if (destination !== null) {
    body = (
      <GuestFrame>
        <LoadingState label={redirectLabel(destination)} />
      </GuestFrame>
    );
  } else if (phase.kind === 'signed-in') {
    const admin = phase.profile.user.role === 'ADMIN';
    body = (
      <AppShell
        apiBaseUrl={apiBaseUrl}
        client={resolved.client}
        showSettings
        settingsHref={admin ? '/settings' : '/settings/units'}
        adminSettings={admin}
        headerAside={
          <AccountHeader
            profile={phase.profile}
            showUsers={admin}
            logoutError={logoutError}
            onLogout={() => {
              void logout();
            }}
          />
        }
      >
        {children}
      </AppShell>
    );
  } else {
    body = <GuestFrame>{children}</GuestFrame>;
  }

  return (
    <ThemePreference
      key={phase.kind === 'signed-in' ? phase.profile.user.id : 'signed-out'}
      client={resolved.client}
      active={phase.kind === 'signed-in'}
    >
      <VitaContext.Provider value={contextValue}>{body}</VitaContext.Provider>
    </ThemePreference>
  );
}

function AccountHeader({
  profile,
  showUsers,
  logoutError,
  onLogout,
}: {
  profile: AuthProfile;
  showUsers: boolean;
  logoutError: string | null;
  onLogout: () => void;
}): ReactElement {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <ThemeToggle />
      {showUsers ? (
        <Link
          href="/users"
          className="inline-flex min-h-12 items-center rounded-lg px-3 font-medium"
        >
          Users
        </Link>
      ) : null}
      <p className="text-sm">
        <span className="font-medium">{profile.user.displayName}</span>
        {profile.activeHousehold === null ? null : (
          <span className="text-muted"> · {profile.activeHousehold.name}</span>
        )}
      </p>
      <button
        type="button"
        className={secondaryButtonClassName}
        onClick={onLogout}
      >
        Log out
      </button>
      {logoutError === null ? null : (
        <p role="alert" className="text-sm font-medium">
          {logoutError}
        </p>
      )}
    </div>
  );
}

async function loadSession(
  api: ApiClient,
  signal: AbortSignal,
  setPhase: (phase: GatePhase) => void,
): Promise<void> {
  setPhase({ kind: 'loading' });
  try {
    const status = await api.setupStatus(signal);
    if (signal.aborted) {
      return;
    }
    if (!status.complete) {
      setPhase({ kind: 'needs-setup' });
      return;
    }
    try {
      const profile = await api.me(signal);
      if (signal.aborted) {
        return;
      }
      if (!profile.user.active) {
        setPhase({ kind: 'anonymous' });
        return;
      }
      setPhase({ kind: 'signed-in', profile });
    } catch (error: unknown) {
      if (signal.aborted || isAbortError(error)) {
        return;
      }
      if (error instanceof ApiClientError && error.status === 401) {
        setPhase({ kind: 'anonymous' });
        return;
      }
      setPhase({
        kind: 'error',
        message: apiErrorMessage(
          error,
          'Could not check the signed-in account.',
        ),
      });
    }
  } catch (error: unknown) {
    if (signal.aborted || isAbortError(error)) {
      return;
    }
    setPhase({
      kind: 'error',
      message: apiErrorMessage(
        error,
        'Could not check whether Vita is set up.',
      ),
    });
  }
}

function gateKind(phase: GatePhase): GateKind | null {
  if (phase.kind === 'needs-setup') {
    return 'needs-setup';
  }
  if (phase.kind === 'anonymous') {
    return 'anonymous';
  }
  if (phase.kind === 'signed-in') {
    return phase.profile.user.role === 'ADMIN' ? 'admin' : 'member';
  }
  return null;
}

function resolveClient(
  client: ApiClient | undefined,
  apiBaseUrl: string | null,
  configError: string | null,
): { client: ApiClient | null; error: string | null } {
  if (client !== undefined) {
    return { client, error: null };
  }
  if (configError !== null) {
    return { client: null, error: configError };
  }
  if (apiBaseUrl === null || apiBaseUrl.trim() === '') {
    return { client: null, error: 'API base URL is not configured.' };
  }
  try {
    return { client: createApiClient({ baseUrl: apiBaseUrl }), error: null };
  } catch (error: unknown) {
    const message =
      error instanceof Error && error.message.trim() !== ''
        ? error.message
        : 'API base URL is not configured.';
    return { client: null, error: message };
  }
}

function pathOf(value: string): string {
  const withoutQuery = value.split('?')[0] ?? '/';
  return withoutQuery === '' ? '/' : withoutQuery;
}

function redirectLabel(destination: string): string {
  const path = pathOf(destination);
  if (path === '/setup') {
    return 'Opening setup';
  }
  if (path === '/login') {
    return 'Opening sign in';
  }
  return 'Opening Vita';
}
