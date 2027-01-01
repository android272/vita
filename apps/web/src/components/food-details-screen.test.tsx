import { render, screen } from '@testing-library/react';
import { ApiClientError, type AuthProfile, type FoodRecord } from '@vita/core';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { stubApiClient } from '../test/stub-api-client';
import { FoodDetailsScreen } from './food-details-screen';
import { VitaContext } from './vita-context';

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

const FOOD_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function food(overrides: Partial<FoodRecord> = {}): FoodRecord {
  return {
    id: FOOD_ID,
    householdId: null,
    name: 'Butter, salted',
    description: null,
    source: 'USDA_FDC',
    sourceId: '173410',
    category: 'Dairy',
    brand: null,
    createdById: null,
    nutrients: [
      {
        id: 'n1',
        code: 'FAT',
        name: 'Total lipid (fat)',
        unit: 'g',
        amountPer100g: '81.11',
      },
    ],
    portions: [
      {
        id: 'p1',
        description: '1 tbsp',
        gramWeight: '14.2',
        volumeAmount: '1',
        volumeUnit: 'tbsp',
      },
    ],
    createdAt: '2026-12-21T00:00:00.000Z',
    updatedAt: '2026-12-21T00:00:00.000Z',
    ...overrides,
  };
}

function renderFood(
  getFood: () => Promise<FoodRecord>,
  foodId = FOOD_ID,
): void {
  render(
    <VitaContext.Provider
      value={{
        client: stubApiClient({ getFood }),
        profile: member,
        signIn: () => undefined,
        refreshProfile: async () => undefined,
        logout: async () => undefined,
        continueAfterSetup: () => undefined,
      }}
    >
      <FoodDetailsScreen foodId={foodId} />
    </VitaContext.Provider>,
  );
}

describe('FoodDetailsScreen', () => {
  it('shows the food, nutrients per 100 g, portions, and data source', async () => {
    renderFood(async () => food());

    expect(
      await screen.findByRole('heading', { name: 'Butter, salted' }),
    ).toBeTruthy();
    expect(screen.getByText('Total lipid (fat)')).toBeTruthy();
    expect(screen.getByText('81.11 g')).toBeTruthy();
    expect(screen.getByText('1 tbsp')).toBeTruthy();
    expect(screen.getByText('14.2 g')).toBeTruthy();
    expect(screen.getByText(/USDA FoodData Central/)).toBeTruthy();
    expect(
      screen.getAllByRole('link', { name: 'Data sources and About' }).length,
    ).toBeGreaterThan(0);
    expect(
      screen
        .getAllByRole('link', { name: 'Data sources and About' })[0]
        ?.getAttribute('href'),
    ).toBe('/settings/data-sources');
  });

  it('treats another household custom food as not found', async () => {
    renderFood(async () => {
      throw new ApiClientError(
        'GET /foods/:id failed (404): Food was not found.',
        {
          status: 404,
          url: `http://localhost:3001/foods/${FOOD_ID}`,
        },
      );
    });

    expect(await screen.findByText('Food was not found')).toBeTruthy();
    expect(screen.queryByText('Secret herb')).toBeNull();
    expect(screen.queryByText('USDA FoodData Central')).toBeNull();
  });
});
