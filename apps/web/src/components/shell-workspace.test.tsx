import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { stubApiClient } from '../test/stub-api-client';
import { AppShell } from './app-shell';
import { ModuleScreen } from './module-screen';

vi.mock('next/navigation', () => ({
  usePathname: () => '/recipes',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    className,
    onClick,
  }: {
    href: string;
    children: ReactNode;
    className?: string;
    onClick?: (event: { preventDefault: () => void }) => void;
  }) => (
    <a
      href={href}
      className={className}
      onClick={(event) => {
        onClick?.(event);
      }}
    >
      {children}
    </a>
  ),
}));

describe('workspace restore and drafts', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it('reads workspace from the server again before showing the module', async () => {
    const readWorkspace = vi.fn(async () => ({
      status: 'restored' as const,
      state: {
        schemaVersion: 1,
        destination: '/recipes',
        selectedRecordId: null,
        tabs: ['ingredients'],
        filters: {},
        sort: null,
        scroll: 12,
      },
    }));
    render(
      <AppShell
        apiBaseUrl="http://127.0.0.1:3001"
        client={stubApiClient({
          listModules: async () => [
            {
              id: 'recipes',
              name: 'Recipes',
              description: 'Cook.',
              version: '0.1.0',
              permissions: [],
              enabled: true,
              categories: ['kitchen'],
              aliases: ['cookbook'],
            },
            {
              id: 'sample',
              name: 'Sample',
              description: 'Reference.',
              version: '0.1.0',
              permissions: [],
              enabled: false,
            },
          ],
          readWorkspace,
        })}
      >
        <ModuleScreen moduleId="recipes" />
      </AppShell>,
    );

    expect(screen.queryByRole('heading', { name: 'Recipes' })).toBeNull();
    expect(
      await screen.findByRole('heading', { name: 'Recipes' }),
    ).toBeTruthy();
    expect(readWorkspace).toHaveBeenCalledWith(
      'recipes',
      expect.any(AbortSignal),
    );
    expect(localStorage.length).toBe(0);

    fireEvent.click(screen.getAllByRole('button', { name: 'Search' })[0]!);
    fireEvent.change(screen.getByLabelText('Search Vita'), {
      target: { value: 'cookbook' },
    });
    expect(await screen.findByRole('option', { name: /Recipes/ })).toBeTruthy();
    expect(screen.queryByRole('option', { name: /Sample/ })).toBeNull();
  });

  it('keeps a sample title draft in sessionStorage only', async () => {
    const readWorkspace = vi
      .fn()
      .mockResolvedValueOnce({
        status: 'landing',
        reason: 'unauthorized',
      })
      .mockResolvedValue({
        status: 'restored',
        state: {
          schemaVersion: 1,
          destination: '/sample',
          selectedRecordId: 'note-1',
          tabs: [],
          filters: {},
          sort: null,
          scroll: null,
        },
      });
    render(
      <AppShell
        apiBaseUrl="http://127.0.0.1:3001"
        showSettings
        client={stubApiClient({
          listModules: async () => [
            {
              id: 'sample',
              name: 'Sample',
              description: 'Reference module.',
              version: '0.1.0',
              permissions: ['sample:read'],
              enabled: true,
              categories: ['reference'],
              aliases: ['example'],
            },
          ],
          readWorkspace,
          listSampleNotes: async () => [
            { id: 'note-1', title: 'Secret loaf', fileAssetId: null },
          ],
        })}
      >
        <ModuleScreen moduleId="sample" />
      </AppShell>,
    );

    expect(screen.queryByText('Secret loaf')).toBeNull();
    expect(await screen.findByText(/could not be restored/)).toBeTruthy();
    expect(screen.queryByText('Secret loaf')).toBeNull();
    expect(readWorkspace).toHaveBeenCalledTimes(1);

    const title = screen.getByLabelText('Note title');
    fireEvent.change(title, { target: { value: 'Public soup' } });
    expect(sessionStorage.getItem('vita.draft.sample.note')).toBe(
      'Public soup',
    );
    fireEvent.change(screen.getByLabelText('Private reminder'), {
      target: { value: 'do not store' },
    });
    expect(sessionStorage.getItem('vita.draft.sample.note')).toBe(
      'Public soup',
    );
    expect(JSON.stringify(sessionStorage)).not.toContain('do not store');
    expect(localStorage.length).toBe(0);

    const phone = document.querySelector('[data-nav="tabs"]');
    expect(
      Number(phone?.getAttribute('data-destination-count')),
    ).toBeLessThanOrEqual(5);
    await waitFor(() => {
      expect(
        screen.getAllByRole('button', { name: 'Search' }).length,
      ).toBeGreaterThan(0);
    });
  });
});
