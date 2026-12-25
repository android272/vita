import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { AuthProfile, UsdaNutritionOverview } from '@vita/core';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { stubApiClient } from '../test/stub-api-client';
import { NutritionSettingsScreen } from './nutrition-settings-screen';
import { VitaContext } from './vita-context';

vi.mock('next/navigation', () => ({
  usePathname: () => '/settings/nutrition',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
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

const admin: AuthProfile = {
  user: {
    id: 'user-admin',
    email: null,
    username: 'ada',
    displayName: 'Ada',
    role: 'ADMIN',
    active: true,
  },
  activeHousehold: { id: 'house-1', name: 'Kitchen' },
  householdRole: 'ADMIN',
  memberships: [],
};

function overview(
  batch: UsdaNutritionOverview['batch'] = null,
): UsdaNutritionOverview {
  return {
    catalog: {
      lastDatasetVersion: 'FoodData Central Foundation Foods October 2026',
      lastImportedAt: '2026-12-25T12:00:00.000Z',
      foodCount: 12,
      nutrientCount: 4,
      portionCount: 8,
    },
    history: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        source: 'USDA_FDC',
        datasetVersion: 'FoodData Central Foundation Foods October 2026',
        loadedAt: '2026-12-25T12:00:00.000Z',
        translationStatus: 'SUCCEEDED',
        translatedAt: '2026-12-25T12:00:00.000Z',
        errorMessage: null,
        stagingPurgedAt: '2026-12-25T12:00:00.000Z',
        foodCount: 12,
        nutrientCount: 4,
        portionCount: 8,
        stagingRowCount: 20,
      },
    ],
    retainedStaging: [],
    datasets: [
      {
        id: 'foundation',
        label: 'Foundation Foods',
        datasetVersion: 'FoodData Central Foundation Foods October 2026',
        description: 'Foundation',
      },
      {
        id: 'sr_legacy',
        label: 'SR Legacy',
        datasetVersion: 'FoodData Central SR Legacy April 2018',
        description: 'SR Legacy',
      },
    ],
    batch,
  };
}

function renderScreen(
  client: ReturnType<typeof stubApiClient>,
  profile: AuthProfile = admin,
): void {
  render(
    <VitaContext.Provider
      value={{
        client,
        profile,
        signIn: () => undefined,
        refreshProfile: async () => undefined,
        logout: async () => undefined,
        continueAfterSetup: () => undefined,
      }}
    >
      <NutritionSettingsScreen />
    </VitaContext.Provider>,
  );
}

describe('NutritionSettingsScreen', () => {
  it('renders catalog status, dataset checkboxes, and import history', async () => {
    renderScreen(
      stubApiClient({
        getUsdaNutritionOverview: async () => overview(),
      }),
    );
    expect(await screen.findByText('Foundation Foods')).toBeTruthy();
    expect(screen.getByText('SR Legacy')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Import selected' }),
    ).toBeTruthy();
    expect(screen.getByText('12')).toBeTruthy();
    expect(
      screen
        .getByRole('tab', { name: 'Nutrition' })
        .getAttribute('aria-selected'),
    ).toBe('true');
  });

  it('locks import controls and shows live progress while a batch is active', async () => {
    renderScreen(
      stubApiClient({
        getUsdaNutritionOverview: async () =>
          overview({
            batchId: 'batch-1',
            active: true,
            canStartAnother: false,
            currentDatasetId: 'foundation',
            queuedDatasetIds: ['sr_legacy'],
            items: [
              {
                datasetId: 'foundation',
                label: 'Foundation Foods',
                jobId: '1',
                status: 'Downloading',
                message: 'Downloading USDA dataset foundation.',
                error: null,
                foodCount: null,
                nutrientCount: null,
                portionCount: null,
              },
              {
                datasetId: 'sr_legacy',
                label: 'SR Legacy',
                jobId: '2',
                status: 'Queued',
                message: null,
                error: null,
                foodCount: null,
                nutrientCount: null,
                portionCount: null,
              },
            ],
          }),
      }),
    );
    expect(await screen.findByText(/Status: Downloading/)).toBeTruthy();
    expect(screen.getByText(/Status: Queued/)).toBeTruthy();
    expect(screen.getByText(/Queued next: SR Legacy/)).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Import selected' }),
    ).toHaveProperty('disabled', true);
    expect(
      screen.getByRole('button', { name: 'Upload and import' }),
    ).toHaveProperty('disabled', true);
  });

  it('starts a sequential import for the selected datasets', async () => {
    const startUsdaDownload = vi.fn(async () => ({
      batchId: 'batch-2',
      state: 'queued' as const,
      jobs: [
        { datasetId: 'foundation', jobId: '1', state: 'queued' as const },
        { datasetId: 'sr_legacy', jobId: '2', state: 'queued' as const },
      ],
    }));
    renderScreen(
      stubApiClient({
        getUsdaNutritionOverview: async () => overview(),
        startUsdaDownload,
      }),
    );
    await screen.findByRole('button', { name: 'Import selected' });
    await userEvent.click(
      screen.getByRole('button', { name: 'Import selected' }),
    );
    await waitFor(() => {
      expect(startUsdaDownload).toHaveBeenCalledWith([
        'foundation',
        'sr_legacy',
      ]);
    });
  });
});
