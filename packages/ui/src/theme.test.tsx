import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState, type ReactElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider, ThemeToggle, type ThemePreference } from './theme.js';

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

afterEach(() => {
  document.documentElement.removeAttribute('data-theme');
});

describe('ThemeProvider', () => {
  it('leaves the device fallback in place before a preference loads', () => {
    installMedia(true);
    render(
      <ThemeProvider preference={null} onPreferenceChange={() => undefined}>
        <p>Home</p>
      </ThemeProvider>,
    );
    expect(document.documentElement.getAttribute('data-theme')).toBeNull();
  });

  it('applies light and dark even when the device disagrees', () => {
    installMedia(true);
    const { rerender } = render(
      <ThemeProvider preference="light" onPreferenceChange={() => undefined}>
        <p>Home</p>
      </ThemeProvider>,
    );
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');

    installMedia(false);
    rerender(
      <ThemeProvider preference="dark" onPreferenceChange={() => undefined}>
        <p>Home</p>
      </ThemeProvider>,
    );
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('follows system changes while the preference is system', () => {
    const media = installMedia(true);
    render(
      <ThemeProvider preference="system" onPreferenceChange={() => undefined}>
        <p>Home</p>
      </ThemeProvider>,
    );
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    media.setMatches(false);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('does not write localStorage', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    installMedia(false);
    render(
      <ThemeHarness initial="dark">
        <ThemeToggle />
      </ThemeHarness>,
    );
    expect(setItem).not.toHaveBeenCalled();
    setItem.mockRestore();
  });
});

describe('ThemeToggle', () => {
  it('stays disabled until a preference loads', () => {
    installMedia(true);
    render(
      <ThemeHarness initial={null}>
        <ThemeToggle />
      </ThemeHarness>,
    );
    const loading = screen.getByRole('button', { name: 'Theme is loading' });
    expect(loading.hasAttribute('disabled')).toBe(true);
    expect(document.documentElement.getAttribute('data-theme')).toBeNull();
  });

  it('cycles from the keyboard once a preference is known', async () => {
    const user = userEvent.setup();
    installMedia(true);
    render(
      <ThemeHarness initial="system">
        <ThemeToggle />
      </ThemeHarness>,
    );
    const toggle = screen.getByRole('button', {
      name: 'Theme: System. Switch to light.',
    });
    toggle.focus();
    await user.keyboard('{Enter}');
    expect(
      screen.getByRole('button', { name: 'Theme: Light. Switch to dark.' }),
    ).toBeTruthy();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('moves through the radio choices and shows a load error', async () => {
    const user = userEvent.setup();
    installMedia(false);
    const onRetry = vi.fn();
    const { rerender } = render(
      <ThemeHarness initial="system">
        <ThemeToggle layout="choices" />
      </ThemeHarness>,
    );

    const system = screen.getByRole('radio', { name: 'System' });
    expect((system as HTMLInputElement).checked).toBe(true);
    system.focus();
    await user.keyboard('{ArrowRight}');
    expect(
      (screen.getByRole('radio', { name: 'Light' }) as HTMLInputElement)
        .checked,
    ).toBe(true);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');

    rerender(
      <ThemeProvider
        preference={null}
        error="Could not load the theme."
        onPreferenceChange={() => undefined}
        onRetry={onRetry}
      >
        <ThemeToggle layout="choices" />
      </ThemeProvider>,
    );
    expect(screen.getByRole('alert').textContent).toContain(
      'Could not load the theme.',
    );
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});

function ThemeHarness({
  initial,
  children,
}: {
  initial: ThemePreference | null;
  children: ReactNode;
}): ReactElement {
  const [preference, setPreference] = useState(initial);
  return (
    <ThemeProvider preference={preference} onPreferenceChange={setPreference}>
      {children}
    </ThemeProvider>
  );
}
