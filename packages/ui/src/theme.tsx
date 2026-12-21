'use client';

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import { Button } from './button.js';
import { classes } from './classes.js';
import { FieldError } from './field.js';
import { Icon } from './icon.js';
import { hitTarget, iconButtonClasses } from './styles.js';

export const THEME_PREFERENCES = ['system', 'light', 'dark'] as const;

export type ThemePreference = (typeof THEME_PREFERENCES)[number];

export type ResolvedTheme = 'light' | 'dark';

export function isThemePreference(value: string): value is ThemePreference {
  return (THEME_PREFERENCES as readonly string[]).includes(value);
}

export interface ThemeContextValue {
  /** Signed-in choice. Null until it loads, so the CSS fallback can paint. */
  preference: ThemePreference | null;
  /** Resolved light or dark. Null while the document follows the CSS fallback. */
  resolved: ResolvedTheme | null;
  disabled: boolean;
  error: string | null;
  setPreference: (next: ThemePreference) => void;
  retry: (() => void) | null;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (value === null) {
    throw new Error('useTheme must be used within ThemeProvider.');
  }
  return value;
}

export interface ThemeProviderProps {
  preference: ThemePreference | null;
  onPreferenceChange: (next: ThemePreference) => void;
  disabled?: boolean;
  error?: string | null;
  onRetry?: () => void;
  children: ReactNode;
}

/**
 * Puts `data-theme` on the document element.
 * `light` and `dark` set it explicitly. `system` copies
 * `prefers-color-scheme` and updates when the device changes.
 * `null` removes the attribute so the stylesheet fallback matches the
 * device before the user setting loads.
 * Persistence is not this component's job. The web app saves `core.theme`
 * through the Core settings API. This component does not write `localStorage`.
 */
export function ThemeProvider({
  preference,
  onPreferenceChange,
  disabled = false,
  error = null,
  onRetry,
  children,
}: ThemeProviderProps): ReactElement {
  const [resolved, setResolved] = useState<ResolvedTheme | null>(null);
  const [systemError, setSystemError] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (preference === null) {
      root.removeAttribute('data-theme');
      setResolved(null);
      setSystemError(null);
      return;
    }
    if (preference === 'light' || preference === 'dark') {
      root.setAttribute('data-theme', preference);
      setResolved(preference);
      setSystemError(null);
      return;
    }

    let query: MediaQueryList;
    try {
      query = systemThemeQuery();
    } catch (caught: unknown) {
      root.removeAttribute('data-theme');
      setResolved(null);
      setSystemError(
        caught instanceof Error && caught.message.trim() !== ''
          ? caught.message
          : 'The system theme could not follow this device.',
      );
      return;
    }

    setSystemError(null);
    const apply = (): void => {
      const next: ResolvedTheme = query.matches ? 'dark' : 'light';
      root.setAttribute('data-theme', next);
      setResolved(next);
    };
    apply();
    query.addEventListener('change', apply);
    return () => {
      query.removeEventListener('change', apply);
    };
  }, [preference]);

  useEffect(() => {
    return () => {
      document.documentElement.removeAttribute('data-theme');
    };
  }, []);

  const shownError = error ?? systemError;
  const value: ThemeContextValue = {
    preference,
    resolved,
    disabled,
    error: shownError,
    setPreference: (next) => {
      if (!isThemePreference(next)) {
        throw new Error('Theme must be system, light, or dark.');
      }
      onPreferenceChange(next);
    },
    retry: onRetry ?? null,
  };

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export interface ThemeToggleProps {
  /** Compact cycles the choice. Choices shows System, Light, and Dark. */
  layout?: 'compact' | 'choices';
}

/**
 * Changes the theme preference. Compact is one 44 by 44 CSS pixel button.
 * Choices is a radio group. Arrow keys move between the radios.
 * The control is disabled until a preference is known.
 * The accessible name states the current choice and the next one.
 */
export function ThemeToggle({
  layout = 'compact',
}: ThemeToggleProps): ReactElement {
  const theme = useTheme();
  const errorId = useId();
  const groupName = useId();
  const blocked = theme.disabled || theme.preference === null;

  return (
    <div>
      {layout === 'choices' ? (
        <fieldset disabled={blocked} className="flex flex-wrap gap-2">
          <legend className="sr-only">Theme</legend>
          {THEME_PREFERENCES.map((value) => (
            <label
              key={value}
              className={classes(
                hitTarget,
                'inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3 text-base text-foreground',
              )}
            >
              <input
                type="radio"
                name={groupName}
                value={value}
                checked={theme.preference === value}
                onChange={() => {
                  theme.setPreference(value);
                }}
              />
              <Icon icon={iconFor(value)} />
              <span>{choiceLabel(value)}</span>
            </label>
          ))}
        </fieldset>
      ) : (
        <button
          type="button"
          className={iconButtonClasses('secondary')}
          aria-label={
            theme.preference === null
              ? 'Theme is loading'
              : compactLabel(theme.preference)
          }
          disabled={blocked}
          onClick={() => {
            if (theme.preference === null) {
              return;
            }
            theme.setPreference(nextPreference(theme.preference));
          }}
        >
          <Icon icon={iconFor(theme.preference ?? 'system')} />
        </button>
      )}
      {theme.error === null ? null : (
        <div className="mt-2">
          <FieldError id={errorId}>{theme.error}</FieldError>
          {theme.preference === null && theme.retry !== null ? (
            <Button type="button" variant="secondary" onClick={theme.retry}>
              Try again
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}

function systemThemeQuery(): MediaQueryList {
  if (typeof window.matchMedia !== 'function') {
    throw new Error('This browser cannot follow the system theme.');
  }
  const query = window.matchMedia('(prefers-color-scheme: dark)');
  if (typeof query.addEventListener !== 'function') {
    throw new Error('This browser cannot follow system theme changes.');
  }
  return query;
}

function nextPreference(current: ThemePreference): ThemePreference {
  if (current === 'system') {
    return 'light';
  }
  if (current === 'light') {
    return 'dark';
  }
  return 'system';
}

function compactLabel(current: ThemePreference): string {
  if (current === 'system') {
    return 'Theme: System. Switch to light.';
  }
  if (current === 'light') {
    return 'Theme: Light. Switch to dark.';
  }
  return 'Theme: Dark. Switch to system.';
}

function choiceLabel(value: ThemePreference): string {
  if (value === 'system') {
    return 'System';
  }
  if (value === 'light') {
    return 'Light';
  }
  return 'Dark';
}

function iconFor(value: ThemePreference): LucideIcon {
  if (value === 'light') {
    return Sun;
  }
  if (value === 'dark') {
    return Moon;
  }
  return Monitor;
}
