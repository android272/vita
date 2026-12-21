import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { ApiClientError, type ResolvedSetting } from '@vita/core';
import { ThemeToggle } from '@vita/ui';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { stubApiClient } from '../test/stub-api-client';
import { ThemePreference } from './theme-preference';

class FakeMediaQueryList {
  matches: boolean;
  readonly media = '(prefers-color-scheme: dark)';
  private readonly listeners = new Set<(event: MediaQueryListEvent) => void>();

  constructor(matches: boolean) {
    this.matches = matches;
  }

  addEventListener(
    type: string,
    listener: (event: MediaQueryListEvent) => void,
  ): void {
    if (type === 'change') {
      this.listeners.add(listener);
    }
  }

  removeEventListener(
    type: string,
    listener: (event: MediaQueryListEvent) => void,
  ): void {
    if (type === 'change') {
      this.listeners.delete(listener);
    }
  }

  setMatches(matches: boolean): void {
    this.matches = matches;
    const event = { matches, media: this.media } as MediaQueryListEvent;
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}

function installMedia(matches: boolean): FakeMediaQueryList {
  const media = new FakeMediaQueryList(matches);
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: () => media,
  });
  return media;
}

function resolved(value: string): ResolvedSetting {
  return {
    key: 'core.theme',
    value,
    source: 'user',
    declaredScope: 'user',
  };
}

describe('ThemePreference', () => {
  it('keeps the device fallback until core.theme loads, then persists a change', async () => {
    const user = userEvent.setup();
    installMedia(true);
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    let resolveLoad: (value: ResolvedSetting) => void = () => undefined;
    const getSetting = vi.fn(
      () =>
        new Promise<ResolvedSetting>((resolve) => {
          resolveLoad = resolve;
        }),
    );
    const setSetting = vi.fn(async () => resolved('dark'));
    const client = stubApiClient({ getSetting, setSetting });

    render(
      <ThemePreference client={client} active>
        <ThemeToggle />
      </ThemePreference>,
    );

    expect(document.documentElement.getAttribute('data-theme')).toBeNull();
    expect(
      screen
        .getByRole('button', { name: 'Theme is loading' })
        .hasAttribute('disabled'),
    ).toBe(true);
    expect(getSetting).toHaveBeenCalledWith(
      'core.theme',
      expect.any(AbortSignal),
    );

    resolveLoad(resolved('light'));
    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    });

    await user.click(
      screen.getByRole('button', { name: 'Theme: Light. Switch to dark.' }),
    );
    await waitFor(() => {
      expect(setSetting).toHaveBeenCalledWith('core.theme', 'dark');
    });
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(setItem).not.toHaveBeenCalled();
    setItem.mockRestore();
  });

  it('follows prefers-color-scheme for system and live device changes', async () => {
    const media = installMedia(true);
    const client = stubApiClient({
      getSetting: async () => resolved('system'),
    });
    render(
      <ThemePreference client={client} active>
        <ThemeToggle />
      </ThemePreference>,
    );

    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    });
    media.setMatches(false);
    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    });
  });

  it('rolls back a failed save and clears the theme on sign-out', async () => {
    const user = userEvent.setup();
    installMedia(false);
    const setSetting = vi.fn(async () => {
      throw new ApiClientError('PUT /settings/values/:key failed (500).', {
        status: 500,
        url: 'http://127.0.0.1:3001/settings/values/core.theme',
      });
    });
    const client = stubApiClient({
      getSetting: async () => resolved('light'),
      setSetting,
    });

    function Harness(): ReactElement {
      const [active, setActive] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setActive(false)}>
            Sign out
          </button>
          <ThemePreference client={client} active={active}>
            <ThemeToggle />
          </ThemePreference>
        </>
      );
    }

    render(<Harness />);
    await screen.findByRole('button', {
      name: 'Theme: Light. Switch to dark.',
    });
    await user.click(
      screen.getByRole('button', { name: 'Theme: Light. Switch to dark.' }),
    );
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Could not save the theme.',
    );
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBeNull();
    });
  });

  it('shows an error when the stored theme is not one of the three values', async () => {
    installMedia(false);
    const client = stubApiClient({
      getSetting: async () => resolved('blue'),
    });
    render(
      <ThemePreference client={client} active>
        <ThemeToggle />
      </ThemePreference>,
    );
    expect((await screen.findByRole('alert')).textContent).toContain(
      'core.theme must be system, light, or dark',
    );
    expect(document.documentElement.getAttribute('data-theme')).toBeNull();
  });
});
