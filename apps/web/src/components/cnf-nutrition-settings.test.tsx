import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { AuthProfile, CnfNutritionOverview } from '@vita/core';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { stubApiClient } from '../test/stub-api-client';
import { CnfNutritionSettings } from './cnf-nutrition-settings';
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
  batch: CnfNutritionOverview['batch'] = null,
): CnfNutritionOverview {
  return {
    catalog: {
      lastDatasetVersion: 'Canadian Nutrient File 2026',
      lastImportedAt: '2026-12-25T12:00:00.000Z',
      foodCount: 2,
      nutrientCount: 4,
      portionCount: 3,
    },
    history: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        sourceCode: 'CNF',
        domain: 'nutrition',
        datasetVersion: 'Canadian Nutrient File 2026',
        loadedAt: '2026-12-25T12:00:00.000Z',
        translationStatus: 'SUCCEEDED',
        translatedAt: '2026-12-25T12:00:00.000Z',
        errorMessage: null,
        stagingPurgedAt: '2026-12-25T12:00:00.000Z',
        entityCounts: { foods: 2, nutrientDefinitions: 4, portions: 3 },
        totalImportedCount: 2,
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
        id: 'cnf_2026',
        label: 'Canadian Nutrient File 2026',
        datasetVersion: 'Canadian Nutrient File 2026',
        description: 'CNF',
      },
    ],
    batch,
    queueBusy: batch?.active === true,
  };
}

function renderSection(client: ReturnType<typeof stubApiClient>): void {
  render(
    <VitaContext.Provider
      value={{
        client,
        profile: admin,
        signIn: () => undefined,
        refreshProfile: async () => undefined,
        logout: async () => undefined,
        continueAfterSetup: () => undefined,
      }}
    >
      <CnfNutritionSettings />
    </VitaContext.Provider>,
  );
}

describe('CnfNutritionSettings', () => {
  it('renders CNF catalog status and starts the official download', async () => {
    const startCnfDownload = vi.fn(async () => ({
      batchId: 'batch-cnf',
      state: 'queued' as const,
      jobs: [{ datasetId: 'cnf_2026', jobId: '1', state: 'queued' as const }],
    }));
    renderSection(
      stubApiClient({
        getCnfNutritionOverview: async () => overview(),
        startCnfDownload,
      }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Canadian Nutrient File' }),
    ).toBeTruthy();
    expect(
      screen.getAllByText('Canadian Nutrient File 2026').length,
    ).toBeGreaterThan(0);
    await userEvent.click(
      screen.getByRole('button', { name: 'Import CNF 2026' }),
    );
    await waitFor(() => {
      expect(startCnfDownload).toHaveBeenCalled();
    });
  });

  it('shows live progress and a user-facing error', async () => {
    renderSection(
      stubApiClient({
        getCnfNutritionOverview: async () =>
          overview({
            batchId: 'batch-cnf',
            active: true,
            canStartAnother: false,
            currentDatasetId: 'cnf_2026',
            queuedDatasetIds: [],
            items: [
              {
                datasetId: 'cnf_2026',
                label: 'Canadian Nutrient File 2026',
                jobId: '1',
                status: 'Failed',
                message: 'Failed',
                error:
                  'The zip does not contain a Canadian Nutrient File CSV dataset.',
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
        'The zip does not contain a Canadian Nutrient File CSV dataset.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Import CNF 2026' }),
    ).toHaveProperty('disabled', true);
  });
});
