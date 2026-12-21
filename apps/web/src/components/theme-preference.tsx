'use client';

import { isAbortError, type ApiClient } from '@vita/core';
import { ThemeProvider, type ThemePreference } from '@vita/ui';
import {
  useCallback,
  useEffect,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { apiErrorMessage } from '../lib/api-error-message';
import { THEME_SETTING_KEY, themeFromSetting } from '../lib/theme-setting';

export interface ThemePreferenceProps {
  client: ApiClient | null;
  /** True while a person is signed in. Logging out clears the applied theme. */
  active: boolean;
  children: ReactNode;
}

/**
 * Loads and saves `core.theme` for the signed-in user.
 * Until the response arrives, the preference stays null so the stylesheet
 * can follow `prefers-color-scheme`. Nothing is written to `localStorage`.
 */
export function ThemePreference({
  client,
  active,
  children,
}: ThemePreferenceProps): ReactElement {
  const [stored, setStored] = useState<ThemePreference | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const missingClient = active && client === null;
  // Hide a previous person's choice as soon as the session ends. AuthGate
  // also remounts this component when the signed-in user changes.
  const preference = active && !missingClient ? stored : null;
  const shownError = missingClient
    ? 'The theme could not load because the API client is missing.'
    : active
      ? error
      : null;

  useEffect(() => {
    if (!active || client === null) {
      return;
    }
    const controller = new AbortController();
    void loadTheme(client, controller.signal, setStored, setError);
    return () => {
      controller.abort();
    };
  }, [active, attempt, client]);

  const change = useCallback(
    (next: ThemePreference) => {
      if (client === null) {
        setError(
          'The theme could not be saved because the API client is missing.',
        );
        return;
      }
      const previous = preference;
      setStored(next);
      setPending(true);
      setError(null);
      void saveTheme(client, next, previous, setStored, setError, setPending);
    },
    [client, preference],
  );

  return (
    <ThemeProvider
      preference={preference}
      onPreferenceChange={change}
      disabled={pending}
      error={shownError}
      onRetry={() => {
        setError(null);
        setAttempt((current) => current + 1);
      }}
    >
      {children}
    </ThemeProvider>
  );
}

async function loadTheme(
  client: ApiClient,
  signal: AbortSignal,
  setPreference: (value: ThemePreference | null) => void,
  setError: (value: string | null) => void,
): Promise<void> {
  try {
    const resolved = await client.getSetting(THEME_SETTING_KEY, signal);
    if (signal.aborted) {
      return;
    }
    setPreference(themeFromSetting(resolved.value));
    setError(null);
  } catch (error: unknown) {
    if (signal.aborted || isAbortError(error)) {
      return;
    }
    setPreference(null);
    setError(apiErrorMessage(error, 'Could not load the theme.'));
  }
}

async function saveTheme(
  client: ApiClient,
  next: ThemePreference,
  previous: ThemePreference | null,
  setPreference: (value: ThemePreference | null) => void,
  setError: (value: string | null) => void,
  setPending: (value: boolean) => void,
): Promise<void> {
  try {
    const resolved = await client.setSetting(THEME_SETTING_KEY, next);
    setPreference(themeFromSetting(resolved.value));
    setError(null);
  } catch (error: unknown) {
    if (isAbortError(error)) {
      return;
    }
    setPreference(previous);
    setError(apiErrorMessage(error, 'Could not save the theme.'));
  } finally {
    setPending(false);
  }
}
