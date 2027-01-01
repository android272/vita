import { render, screen } from '@testing-library/react';
import type { AuthProfile } from '@vita/core';
import { describe, expect, it, vi } from 'vitest';
import { stubApiClient } from '../test/stub-api-client';
import { LinkedFoodsSettings } from './linked-foods-settings';
import { VitaContext } from './vita-context';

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

describe('LinkedFoodsSettings', () => {
  it('shows rebuild and source priority for an admin', async () => {
    render(
      <VitaContext.Provider
        value={{
          client: stubApiClient({
            getLinkedFoodStatus: async () => ({
              priority: ['USDA_FDC', 'CNF', 'OPEN_FOOD_FACTS'],
              withdrawnSources: [],
              linkedFoodCount: 2,
              lastRebuild: null,
            }),
            rebuildLinkedFoods: vi.fn(),
          }),
          profile: admin,
          signIn: () => undefined,
          refreshProfile: async () => undefined,
          logout: async () => undefined,
          continueAfterSetup: () => undefined,
        }}
      >
        <LinkedFoodsSettings />
      </VitaContext.Provider>,
    );
    expect(await screen.findByText('2 combined foods.')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Rebuild combined foods' }),
    ).toBeTruthy();
    expect(screen.getByText('1. USDA FoodData Central')).toBeTruthy();
  });
});
