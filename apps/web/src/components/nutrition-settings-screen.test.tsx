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
        sourceCode: 'USDA_FDC',
        domain: 'nutrition',
        datasetVersion: 'FoodData Central Foundation Foods October 2026',
        loadedAt: '2026-12-25T12:00:00.000Z',
        translationStatus: 'SUCCEEDED',
        translatedAt: '2026-12-25T12:00:00.000Z',
        errorMessage: null,
        stagingPurgedAt: '2026-12-25T12:00:00.000Z',
        entityCounts: { foods: 12, nutrientDefinitions: 4, portions: 8 },
        totalImportedCount: 12,
        stagingRowCount: 20,
        report: null,
        resumable: false,
        checkpointPhase: null,
        checkpointOrdinal: null,
        resumeExpiresAt: null,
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
    await userEvent.click(
      screen.getByRole('button', {
        name: /FoodData Central Foundation Foods October 2026/,
      }),
    );
    expect(screen.getByText('No report available')).toBeTruthy();
  });

  it('shows Resume for a resumable failed import', async () => {
    const resumeUsdaImport = vi.fn(async () => ({
      jobId: '9',
      state: 'queued' as const,
    }));
    renderScreen(
      stubApiClient({
        getUsdaNutritionOverview: async () => ({
          ...overview(),
          history: [
            {
              id: '22222222-2222-4222-8222-222222222222',
              sourceCode: 'USDA_FDC',
              domain: 'nutrition',
              datasetVersion: 'FoodData Central Foundation Foods October 2026',
              loadedAt: '2026-12-25T12:00:00.000Z',
              translationStatus: 'FAILED',
              translatedAt: null,
              errorMessage: 'USDA import was interrupted before it finished.',
              stagingPurgedAt: '2026-12-25T12:00:00.000Z',
              entityCounts: null,
              totalImportedCount: null,
              stagingRowCount: 20,
              report: null,
              resumable: true,
              checkpointPhase: 'writing',
              checkpointOrdinal: 250,
              resumeExpiresAt: '2027-01-08T12:00:00.000Z',
            },
          ],
        }),
        resumeUsdaImport,
      }),
    );
    expect(await screen.findByRole('button', { name: 'Resume' })).toBeTruthy();
    await userEvent.type(
      screen.getByLabelText('Server path of the original files'),
      'foundation',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(resumeUsdaImport).toHaveBeenCalledWith(
      '22222222-2222-4222-8222-222222222222',
      'foundation',
    );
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
                message: 'Downloading archive',
                error: null,
                progressPercent: 15,
                stageLabel: 'Downloading archive',
                foodCount: null,
                nutrientCount: null,
                portionCount: null,
              },
              {
                datasetId: 'sr_legacy',
                label: 'SR Legacy',
                jobId: '2',
                status: 'Queued',
                message: 'Queued',
                error: null,
                progressPercent: 0,
                stageLabel: 'Queued',
                foodCount: null,
                nutrientCount: null,
                portionCount: null,
              },
            ],
          }),
      }),
    );
    expect(await screen.findByText('Downloading archive · 15%')).toBeTruthy();
    expect(screen.getByText('Queued · 0%')).toBeTruthy();
    const bars = screen.getAllByRole('progressbar');
    expect(bars).toHaveLength(2);
    expect(bars[0]?.getAttribute('aria-valuenow')).toBe('15');
    expect(bars[0]?.getAttribute('aria-valuemin')).toBe('0');
    expect(bars[0]?.getAttribute('aria-valuemax')).toBe('100');
    expect(bars[0]?.getAttribute('aria-label')).toBe(
      'Foundation Foods import progress',
    );
    expect(bars[1]?.getAttribute('aria-valuenow')).toBe('0');
    expect(screen.queryByText(/\/tmp\//)).toBeNull();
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

  it('renders completed counts and a clean failure without raw log text', async () => {
    renderScreen(
      stubApiClient({
        getUsdaNutritionOverview: async () =>
          overview({
            batchId: 'batch-3',
            active: true,
            canStartAnother: false,
            currentDatasetId: 'sr_legacy',
            queuedDatasetIds: [],
            items: [
              {
                datasetId: 'foundation',
                label: 'Foundation Foods',
                jobId: '1',
                status: 'Completed',
                message: 'Completed',
                error: null,
                progressPercent: 100,
                stageLabel: 'Completed',
                foodCount: 424,
                nutrientCount: 234,
                portionCount: 123,
              },
              {
                datasetId: 'sr_legacy',
                label: 'SR Legacy',
                jobId: '2',
                status: 'Failed',
                message: 'Failed',
                error: 'translation failed',
                progressPercent: 40,
                stageLabel: 'Failed',
                foodCount: null,
                nutrientCount: null,
                portionCount: null,
              },
            ],
          }),
      }),
    );
    expect(await screen.findByText('Completed · 100%')).toBeTruthy();
    expect(screen.getByText('Failed · 40%')).toBeTruthy();
    expect(
      screen.getByText('424 foods, 234 nutrients, 123 portions'),
    ).toBeTruthy();
    expect(screen.getByText('translation failed')).toBeTruthy();
    const completed = screen.getByRole('progressbar', {
      name: 'Foundation Foods import progress',
    });
    const failed = screen.getByRole('progressbar', {
      name: 'SR Legacy import progress',
    });
    expect(completed.getAttribute('aria-valuenow')).toBe('100');
    expect(failed.getAttribute('aria-valuenow')).toBe('40');
    expect(screen.queryByText(/\/tmp\//)).toBeNull();
    expect(screen.queryByText(/bytes/)).toBeNull();
    expect(screen.queryByText(/Read 6 USDA files/)).toBeNull();
  });

  it('shows processed rows and bytes while an import is running', async () => {
    renderScreen(
      stubApiClient({
        getUsdaNutritionOverview: async () =>
          overview({
            batchId: 'batch-progress',
            active: true,
            canStartAnother: false,
            currentDatasetId: 'foundation',
            queuedDatasetIds: [],
            items: [
              {
                datasetId: 'foundation',
                label: 'Foundation Foods',
                jobId: '3',
                status: 'Importing',
                message: 'Staging dataset',
                error: null,
                progressPercent: 60,
                stageLabel: 'Staging dataset',
                foodCount: null,
                nutrientCount: null,
                portionCount: null,
                processedRows: 1200,
                processedBytes: 4096,
                totalBytes: 8192,
              },
            ],
          }),
      }),
    );
    expect(await screen.findByText('Staging dataset · 60%')).toBeTruthy();
    expect(screen.getByText('1200 rows, 4096 of 8192 bytes')).toBeTruthy();
  });

  it('keeps a finished batch visible and shows upload progress', async () => {
    renderScreen(
      stubApiClient({
        getUsdaNutritionOverview: async () =>
          overview({
            batchId: 'batch-4',
            active: false,
            canStartAnother: true,
            currentDatasetId: null,
            queuedDatasetIds: [],
            items: [
              {
                datasetId: 'upload',
                label: 'Uploaded zip',
                jobId: '9',
                status: 'Failed',
                message: 'Failed',
                error:
                  'The zip does not contain a USDA FoodData Central CSV dataset.',
                progressPercent: 30,
                stageLabel: 'Failed',
                foodCount: null,
                nutrientCount: null,
                portionCount: null,
              },
            ],
          }),
      }),
    );
    expect(await screen.findByText('Failed · 30%')).toBeTruthy();
    expect(
      screen.getByText(
        'The zip does not contain a USDA FoodData Central CSV dataset.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole('progressbar', { name: 'Uploaded zip import progress' }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'The last import finished. You can start another import now.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Import selected' }),
    ).toHaveProperty('disabled', false);
  });
});
