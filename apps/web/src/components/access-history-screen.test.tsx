import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { AuthProfile } from '@vita/core';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { stubApiClient } from '../test/stub-api-client';
import { AccessHistoryScreen } from './access-history-screen';
import { VitaContext } from './vita-context';

vi.mock('next/navigation', () => ({
  usePathname: () => '/settings/privacy',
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

const profile: AuthProfile = {
  user: {
    id: 'user-member',
    email: null,
    username: 'grace',
    displayName: 'Grace',
    role: 'MEMBER',
    active: true,
  },
  activeHousehold: { id: 'home', name: 'Home' },
  householdRole: 'MEMBER',
  memberships: [
    {
      id: 'member-1',
      userId: 'user-member',
      householdId: 'home',
      role: 'MEMBER',
    },
  ],
};

describe('AccessHistoryScreen', () => {
  it('hides the history list without treating logging as optional', async () => {
    const user = userEvent.setup();
    let hidden = false;
    const client = stubApiClient({
      getSetting: async (key) => ({
        key,
        value: key === 'core.hideAccessHistory' ? hidden : '',
        source: 'user',
        declaredScope: 'user',
      }),
      setSetting: async (key, value) => {
        if (key === 'core.hideAccessHistory') {
          hidden = value === true;
        }
        return {
          key,
          value,
          source: 'user',
          declaredScope: 'user',
        };
      },
      listAuditHistory: async () => ({
        hidden,
        events: [
          {
            id: 'event-1',
            occurredAt: '2026-12-25T12:00:00.000Z',
            actorUserId: 'user-member',
            actorKind: 'USER',
            actorProcess: null,
            action: 'CREATED',
            resourceType: 'recipe',
            resourceId: 'recipe-1',
            moduleId: 'recipes',
            householdId: 'home',
            ownerUserId: null,
            sensitivity: 'STANDARD',
            outcome: 'SUCCESS',
            context: 'DIRECT',
          },
        ],
      }),
    });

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
        <AccessHistoryScreen />
      </VitaContext.Provider>,
    );

    expect(await screen.findByText('Created · recipe')).toBeTruthy();
    await user.click(screen.getByLabelText('Hide access history'));
    await waitFor(() => {
      expect(
        screen.getByText(
          'Access history is hidden. Recording continues. Uncheck Hide access history to show the list again.',
        ),
      ).toBeTruthy();
    });
    expect(screen.queryByText('Created · recipe')).toBeNull();
  });
});
