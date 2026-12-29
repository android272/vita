import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AppShellFrame } from './app-shell-frame.js';
import { PHONE_DESTINATION_LIMIT } from './shell-destinations.js';

describe('AppShellFrame', () => {
  it('shows a loading status and keeps the page content hidden', () => {
    render(
      <AppShellFrame
        currentPath="/"
        status={{ kind: 'loading' }}
        onRetry={vi.fn()}
      >
        <p>Home body</p>
      </AppShellFrame>,
    );

    expect(screen.getByRole('status').textContent).toBe('Loading modules');
    expect(screen.queryByText('Home body')).toBeNull();
    expect(
      screen
        .getByRole('link', { name: 'Skip to content' })
        .getAttribute('href'),
    ).toBe('#main');
    expect(document.getElementById('main')?.tabIndex).toBe(-1);
  });

  it('shows an error and a retry control when the module list never loads', () => {
    render(
      <AppShellFrame
        currentPath="/"
        status={{ kind: 'error', message: 'Could not reach the Vita API.' }}
        onRetry={vi.fn()}
      >
        <p>Home body</p>
      </AppShellFrame>,
    );

    expect(screen.getByRole('alert').textContent).toContain(
      'Could not reach the Vita API.',
    );
    expect(screen.queryByText('Home body')).toBeNull();
    expect(
      screen.getAllByRole('button', { name: 'Try again' }).length,
    ).toBeGreaterThan(0);
  });

  it('keeps modules out of the phone bar and caps it at five destinations', () => {
    const { container } = render(
      <AppShellFrame
        currentPath="/"
        showSettings
        pinned={[{ href: '/recipes', label: 'Recipes' }]}
        status={{ kind: 'ready' }}
        onRetry={vi.fn()}
      >
        <h1>Vita</h1>
      </AppShellFrame>,
    );

    const sidebar = container.querySelector('[data-nav="sidebar"]');
    const tabs = container.querySelector('[data-nav="tabs"]');
    expect(sidebar?.className).toContain('hidden');
    expect(sidebar?.className).toContain('md:flex');
    expect(tabs?.className).toContain('md:hidden');
    const count = Number(tabs?.getAttribute('data-destination-count'));
    expect(count).toBeLessThanOrEqual(PHONE_DESTINATION_LIMIT);
    expect(count).toBe(5);
    expect(tabs?.textContent).not.toContain('Recipes');
    expect(sidebar?.textContent).toContain('Recipes');
    expect(screen.getAllByRole('button', { name: 'Search' }).length).toBe(2);
    expect(
      screen.getByRole('button', { name: 'Collapse navigation' }),
    ).toBeTruthy();
  });

  it('shows the gallery-horizontal-end icon on the Switcher button', () => {
    const { container } = render(
      <AppShellFrame
        currentPath="/"
        showSettings
        status={{ kind: 'ready' }}
        onRetry={vi.fn()}
      >
        <h1>Vita</h1>
      </AppShellFrame>,
    );

    const sidebar = container.querySelector('[data-nav="sidebar"]');
    const tabs = container.querySelector('[data-nav="tabs"]');
    const switcherButtons = screen.getAllByRole('button', { name: 'Switcher' });
    expect(switcherButtons).toHaveLength(2);
    expect(sidebar?.contains(switcherButtons[0] ?? null)).toBe(true);
    expect(tabs?.contains(switcherButtons[1] ?? null)).toBe(true);
    for (const button of switcherButtons) {
      expect(
        button.querySelector('svg.lucide-gallery-horizontal-end'),
      ).toBeTruthy();
      expect(button.querySelector('svg.lucide-box')).toBeNull();
    }
  });

  it('explains an empty module list and still shows Home', () => {
    render(
      <AppShellFrame
        currentPath="/"
        status={{ kind: 'empty' }}
        onRetry={vi.fn()}
      >
        <p>Home body</p>
      </AppShellFrame>,
    );

    expect(screen.getByText('No modules are enabled')).toBeTruthy();
    expect(screen.getByText('Home body')).toBeTruthy();
    expect(
      screen.getAllByRole('link', { name: 'Home' }).length,
    ).toBeGreaterThan(0);
  });

  it('collapses the desktop navigation from the keyboard', () => {
    render(
      <AppShellFrame
        currentPath="/"
        status={{ kind: 'ready' }}
        onRetry={vi.fn()}
      >
        <p>Home body</p>
      </AppShellFrame>,
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Collapse navigation' }),
    );
    expect(
      screen.getByRole('button', { name: 'Expand navigation' }),
    ).toBeTruthy();
  });

  it('renders account controls in the header', () => {
    render(
      <AppShellFrame
        currentPath="/"
        status={{ kind: 'ready' }}
        onRetry={vi.fn()}
        headerAside={<button type="button">Log out</button>}
      >
        <p>Home body</p>
      </AppShellFrame>,
    );

    expect(screen.getByRole('button', { name: 'Log out' })).toBeTruthy();
    expect(screen.getByText('Home body')).toBeTruthy();
  });

  it('clips horizontal overflow without creating a sticky containing scrollport', () => {
    const { container } = render(
      <AppShellFrame
        currentPath="/"
        status={{ kind: 'ready' }}
        onRetry={vi.fn()}
      >
        <p>Home body</p>
      </AppShellFrame>,
    );

    const shell = container.firstElementChild;
    expect(shell?.className).toContain('overflow-x-clip');
    expect(shell?.className).not.toContain('overflow-x-hidden');
  });
});
