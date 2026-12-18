import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiClientError, type ApiClient, type ModuleSummary } from '@vita/core';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from './app-shell';
import { ModuleScreen } from './module-screen';

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    className,
    ...rest
  }: {
    href: string;
    children: ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className} {...rest}>
      {children}
    </a>
  ),
}));

function shellClient(listModules: ApiClient['listModules']): ApiClient {
  return {
    listModules,
    login: () => Promise.reject(new Error('The shell does not log in.')),
    logout: () => Promise.reject(new Error('The shell does not log out.')),
    me: () => Promise.reject(new Error('The shell does not read the session.')),
    setupStatus: () =>
      Promise.reject(new Error('The shell does not read setup status.')),
    setup: () => Promise.reject(new Error('The shell does not run setup.')),
    listUsers: () =>
      Promise.reject(new Error('The shell does not list users.')),
    createUser: () =>
      Promise.reject(new Error('The shell does not create users.')),
    updateUser: () =>
      Promise.reject(new Error('The shell does not update users.')),
    deactivateUser: () =>
      Promise.reject(new Error('The shell does not deactivate users.')),
    reactivateUser: () =>
      Promise.reject(new Error('The shell does not reactivate users.')),
    resetUserPassword: () =>
      Promise.reject(new Error('The shell does not reset passwords.')),
  };
}

function module(id: string, name: string, enabled: boolean): ModuleSummary {
  return {
    id,
    name,
    description: `${name} description.`,
    version: '0.1.0',
    permissions: [],
    enabled,
  };
}

describe('AppShell', () => {
  beforeEach(() => {
    document.title = 'Vita';
  });

  it('hides a disabled module and removes it after the API turns it off', async () => {
    let recipesEnabled = true;
    const client = shellClient(async () => [
      module('recipes', 'Recipes', recipesEnabled),
      module('sample', 'Sample', false),
    ]);

    render(
      <AppShell apiBaseUrl="http://127.0.0.1:3001" client={client}>
        <p>Home body</p>
      </AppShell>,
    );

    expect(
      (await screen.findAllByRole('link', { name: 'Recipes' })).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: 'Sample' })).toBeNull();
    expect(screen.getByText('Home body')).toBeTruthy();

    recipesEnabled = false;
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));

    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Recipes' })).toBeNull();
    });
  });

  it('shows the API error and retries', async () => {
    let fail = true;
    const client = shellClient(async () => {
      if (fail) {
        throw new ApiClientError('GET /modules failed (503).', {
          status: 503,
          url: 'http://127.0.0.1:3001/modules',
        });
      }
      return [module('pantry', 'Pantry', true)];
    });

    render(
      <AppShell apiBaseUrl="http://127.0.0.1:3001" client={client}>
        <p>Home body</p>
      </AppShell>,
    );

    expect((await screen.findByRole('alert')).textContent).toContain(
      'GET /modules failed (503).',
    );
    expect(screen.queryByText('Home body')).toBeNull();

    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      (await screen.findAllByRole('link', { name: 'Pantry' })).length,
    ).toBeGreaterThan(0);
    expect(screen.getByText('Home body')).toBeTruthy();
  });

  it('shows a configuration error without calling the network', () => {
    render(
      <AppShell
        apiBaseUrl={null}
        configError="NEXT_PUBLIC_API_URL is not set. Set it to the Vita API base URL."
      >
        <p>Home body</p>
      </AppShell>,
    );

    expect(screen.getByRole('alert').textContent).toContain(
      'NEXT_PUBLIC_API_URL is not set',
    );
    expect(screen.queryByText('Home body')).toBeNull();
  });
});

describe('ModuleScreen', () => {
  beforeEach(() => {
    document.title = 'Vita';
  });

  function client(): ApiClient {
    return shellClient(async () => [
      module('recipes', 'Recipes', true),
      module('sample', 'Sample', false),
    ]);
  }

  it('renders an enabled module from the registry', async () => {
    render(
      <AppShell apiBaseUrl="http://127.0.0.1:3001" client={client()}>
        <ModuleScreen moduleId="recipes" />
      </AppShell>,
    );

    expect(
      await screen.findByRole('heading', { name: 'Recipes' }),
    ).toBeTruthy();
    expect(screen.getByText('Recipes description.')).toBeTruthy();
    expect(document.title).toBe('Recipes · Vita');
  });

  it('tells the household when that module is turned off', async () => {
    render(
      <AppShell apiBaseUrl="http://127.0.0.1:3001" client={client()}>
        <ModuleScreen moduleId="sample" />
      </AppShell>,
    );

    expect(await screen.findByText('Sample is turned off')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Sample' })).toBeNull();
  });

  it('reports an id that is not registered', async () => {
    render(
      <AppShell apiBaseUrl="http://127.0.0.1:3001" client={client()}>
        <ModuleScreen moduleId="missing" />
      </AppShell>,
    );

    expect(await screen.findByText('Module not found')).toBeTruthy();
    expect(
      screen.getByText('No registered module has the id "missing".'),
    ).toBeTruthy();
  });
});
