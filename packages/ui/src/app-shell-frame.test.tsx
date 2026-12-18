import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AppShellFrame } from './app-shell-frame.js';
import { shellNavLinks } from './module-nav.js';

const modules = [
  { id: 'recipes', name: 'Recipes', enabled: true },
  { id: 'sample', name: 'Sample', enabled: false },
];

describe('AppShellFrame', () => {
  it('shows a loading status and keeps the page content hidden', () => {
    render(
      <AppShellFrame
        currentPath="/"
        links={shellNavLinks([])}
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
    const onRetry = vi.fn();
    render(
      <AppShellFrame
        currentPath="/"
        links={shellNavLinks([])}
        status={{ kind: 'error', message: 'Could not reach the Vita API.' }}
        onRetry={onRetry}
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

  it('leaves a turned-off module out of both navs and keeps the page', () => {
    const { container } = render(
      <AppShellFrame
        currentPath="/"
        links={shellNavLinks(modules)}
        status={{ kind: 'ready' }}
        onRetry={vi.fn()}
      >
        <h1>Vita</h1>
      </AppShellFrame>,
    );

    expect(screen.getAllByRole('link', { name: 'Recipes' })).toHaveLength(2);
    expect(screen.queryByRole('link', { name: 'Sample' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Vita' })).toBeTruthy();

    const sidebar = container.querySelector('[data-nav="sidebar"]');
    const tabs = container.querySelector('[data-nav="tabs"]');
    expect(sidebar?.className).toContain('hidden');
    expect(sidebar?.className).toContain('md:block');
    expect(tabs?.className).toContain('md:hidden');
    expect(tabs?.querySelector('ul')?.className).toContain('overflow-x-auto');
    expect(container.firstElementChild?.className).toContain(
      'overflow-x-hidden',
    );
  });

  it('explains an empty module list and still shows Home', () => {
    render(
      <AppShellFrame
        currentPath="/"
        links={shellNavLinks([
          { id: 'sample', name: 'Sample', enabled: false },
        ])}
        status={{ kind: 'empty' }}
        onRetry={vi.fn()}
      >
        <p>Home body</p>
      </AppShellFrame>,
    );

    expect(screen.getByText('No modules are enabled')).toBeTruthy();
    expect(screen.getByText('Home body')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Sample' })).toBeNull();
    expect(
      screen.getAllByRole('link', { name: 'Home' }).length,
    ).toBeGreaterThan(0);
  });

  it('renders account controls in the header', () => {
    render(
      <AppShellFrame
        currentPath="/"
        links={shellNavLinks(modules)}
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
});
