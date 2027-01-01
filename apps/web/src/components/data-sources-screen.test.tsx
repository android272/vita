import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type {
  AuthProfile,
  FoodRecord,
  FoodSearchPage,
  NutritionDataSourcesResponse,
} from '@vita/core';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { stubApiClient } from '../test/stub-api-client';
import { DataSourcesScreen } from './data-sources-screen';
import { VitaContext } from './vita-context';

vi.mock('next/navigation', () => ({
  usePathname: () => '/settings/data-sources',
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

const member: AuthProfile = {
  user: {
    id: 'user-member',
    email: null,
    username: 'grace',
    displayName: 'Grace',
    role: 'MEMBER',
    active: true,
  },
  activeHousehold: { id: 'house-1', name: 'Kitchen' },
  householdRole: 'MEMBER',
  memberships: [],
};

const admin: AuthProfile = {
  ...member,
  user: { ...member.user, id: 'user-admin', username: 'ada', role: 'ADMIN' },
};

function sources(
  overrides: Partial<NutritionDataSourcesResponse> = {},
): NutritionDataSourcesResponse {
  return {
    sources: [
      {
        source: 'USDA_FDC',
        imported: true,
        foodCount: 12,
        datasetVersion: 'FoodData Central Foundation Foods October 2026',
      },
      {
        source: 'CNF',
        imported: false,
        foodCount: 0,
        datasetVersion: null,
      },
      {
        source: 'OPEN_FOOD_FACTS',
        imported: false,
        foodCount: 0,
        datasetVersion: null,
      },
    ],
    ...overrides,
  };
}

function food(overrides: Partial<FoodRecord> = {}): FoodRecord {
  return {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    householdId: null,
    name: 'Hazelnut spread',
    description: null,
    source: 'OPEN_FOOD_FACTS',
    sourceId: '3017620422003',
    category: null,
    brand: 'Ferrero',
    createdById: null,
    nutrients: [],
    portions: [],
    createdAt: '2026-12-21T00:00:00.000Z',
    updatedAt: '2026-12-21T00:00:00.000Z',
    ...overrides,
  };
}

function renderScreen(
  profile: AuthProfile,
  client = stubApiClient({
    getNutritionDataSources: async () => sources(),
  }),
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
      <DataSourcesScreen />
    </VitaContext.Provider>,
  );
}

describe('DataSourcesScreen', () => {
  it('shows credits to a household member and marks unused sources as not imported', async () => {
    renderScreen(member);

    expect(
      await screen.findByRole('heading', { name: 'Data sources and About' }),
    ).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Data sources' })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'Nutrition' })).toBeNull();
    expect(
      screen.getByRole('heading', { name: 'USDA FoodData Central' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: 'Canadian Nutrient File' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: 'Open Food Facts' }),
    ).toBeTruthy();
    expect(
      screen.getByText('USDA FoodData Central is in the public domain (CC0).'),
    ).toBeTruthy();
    expect(
      screen.getByText('Canadian Nutrient File, Health Canada, 2026'),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Contains information licensed under the Open Government Licence - Canada.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByText('Vita is not endorsed by Health Canada.'),
    ).toBeTruthy();
    expect(
      screen.getByText('Open Food Facts and its contributors'),
    ).toBeTruthy();
    expect(
      screen.getByText('Vita does not import Open Food Facts images.'),
    ).toBeTruthy();
    expect(
      screen.getByText(
        '12 foods. Latest dataset: FoodData Central Foundation Foods October 2026',
      ),
    ).toBeTruthy();
    expect(screen.getAllByText('Not imported')).toHaveLength(2);
    expect(screen.queryByText(/error/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /download/i })).toBeNull();
  });

  it('shows the same credits to an admin', async () => {
    renderScreen(admin);
    expect(
      await screen.findByText('Canadian Nutrient File, Health Canada, 2026'),
    ).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Nutrition' })).toBeTruthy();
  });

  it('searches the local catalog, including Open Food Facts, and links to food details', async () => {
    const user = userEvent.setup();
    const searchFoods = vi.fn(async (): Promise<FoodSearchPage> => ({
      query: 'hazelnut',
      source: null,
      limit: 20,
      offset: 0,
      total: 1,
      foods: [food()],
    }));
    renderScreen(
      member,
      stubApiClient({
        getNutritionDataSources: async () => sources(),
        searchFoods,
      }),
    );

    await screen.findByRole('heading', { name: 'Data sources and About' });
    await user.type(
      screen.getByRole('textbox', { name: 'Search foods' }),
      'hazelnut',
    );
    await user.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() => {
      expect(searchFoods).toHaveBeenCalledWith({ q: 'hazelnut', limit: 20 });
    });
    const hit = await screen.findByRole('link', { name: /Hazelnut spread/ });
    expect(hit.getAttribute('href')).toBe(
      '/foods/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    );
    expect(hit.textContent).toContain('Open Food Facts');
  });
});
