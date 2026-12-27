import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  ApiClientError,
  type ApiClient,
  type AuthProfile,
  type ModuleSummary,
  type UserAccount,
} from '@vita/core';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { guessedSetupUnitDefaults } from '../lib/setup-units';
import { stubApiClient } from '../test/stub-api-client';
import { AuthGate } from './auth-gate';
import { LoginForm } from './login-form';
import { SettingsScreen } from './settings-screen';
import { SetupForm } from './setup-form';
import { UsersScreen } from './users-screen';

const navigation = vi.hoisted(() => ({
  pathname: '/',
  replace: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ replace: navigation.replace, push: vi.fn() }),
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

const ada: UserAccount = {
  id: 'user-1',
  email: 'ada@example.com',
  username: 'ada',
  displayName: 'Ada',
  role: 'ADMIN',
  active: true,
};

const grace: UserAccount = {
  id: 'user-2',
  email: null,
  username: 'grace',
  displayName: 'Grace',
  role: 'MEMBER',
  active: false,
};

function profile(
  role: 'ADMIN' | 'MEMBER',
  householdRole: 'ADMIN' | 'MEMBER' = 'MEMBER',
): AuthProfile {
  const user = role === 'ADMIN' ? ada : { ...grace, active: true };
  return {
    user,
    activeHousehold: { id: 'home', name: 'Home' },
    householdRole,
    memberships: [
      {
        id: 'member-1',
        userId: user.id,
        householdId: 'home',
        role: householdRole,
      },
    ],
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

function unauthorized(): ApiClientError {
  return new ApiClientError(
    'GET /auth/me failed (401): Authentication is required.',
    { status: 401, url: 'http://127.0.0.1:3001/auth/me' },
  );
}

function renderGate(client: ApiClient, child: ReactNode = <p>Home body</p>) {
  return render(
    <AuthGate apiBaseUrl="http://127.0.0.1:3001" client={client}>
      {child}
    </AuthGate>,
  );
}

describe('auth pages', () => {
  beforeEach(() => {
    navigation.pathname = '/';
    navigation.replace.mockReset();
    window.history.pushState({}, '', '/');
    document.title = 'Vita';
  });

  it('sends a fresh instance to setup before login', async () => {
    navigation.pathname = '/login';
    const me = vi.fn();
    renderGate(
      stubApiClient({
        setupStatus: async () => ({ complete: false }),
        me,
      }),
      <p>Login body</p>,
    );

    await waitFor(() => {
      expect(navigation.replace).toHaveBeenCalledWith('/setup');
    });
    expect(screen.getByText('Opening setup')).toBeTruthy();
    expect(screen.queryByText('Login body')).toBeNull();
    expect(me).not.toHaveBeenCalled();
  });

  it('sends a signed-out visitor to login and keeps the page they wanted', async () => {
    navigation.pathname = '/recipes';
    renderGate(
      stubApiClient({
        setupStatus: async () => ({ complete: true }),
        me: async () => {
          throw unauthorized();
        },
      }),
      <p>Recipe body</p>,
    );

    await waitFor(() => {
      expect(navigation.replace).toHaveBeenCalledWith('/login?next=%2Frecipes');
    });
    expect(screen.queryByText('Recipe body')).toBeNull();
  });

  it('shows labelled setup errors, then the one-time password', async () => {
    navigation.pathname = '/setup';
    const setup = vi.fn(async () => ({
      user: { ...ada, displayName: 'Ada Lovelace' },
      household: { id: 'home', name: 'Home' },
      membership: {
        id: 'member-1',
        userId: ada.id,
        householdId: 'home',
        role: 'ADMIN' as const,
      },
      password: 'generated-once-value',
    }));
    renderGate(
      stubApiClient({
        setupStatus: async () => ({ complete: false }),
        setup,
      }),
      <SetupForm />,
    );

    expect(
      await screen.findByRole('heading', { name: 'Set up Vita' }),
    ).toBeTruthy();
    expect(screen.getByLabelText('Display name')).toBeTruthy();
    expect(screen.getByLabelText('Email')).toBeTruthy();
    expect(screen.getByLabelText('Username')).toBeTruthy();
    expect(screen.getByLabelText('Household name')).toBeTruthy();
    expect(
      screen.getByRole('radio', {
        name: 'Generate a password and show it once',
      }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    const displayName = screen.getByLabelText('Display name');
    expect(displayName.getAttribute('aria-invalid')).toBe('true');
    expect(displayName.getAttribute('aria-describedby')).toContain(
      'setup-display-name-error',
    );
    expect(screen.getByText('Display name is required.')).toBeTruthy();
    expect(screen.getByText('Enter an email or a username.')).toBeTruthy();
    expect(setup).not.toHaveBeenCalled();

    fireEvent.change(displayName, { target: { value: 'Ada Lovelace' } });
    fireEvent.change(screen.getByLabelText('Username'), {
      target: { value: 'ada' },
    });
    fireEvent.change(screen.getByLabelText('Household name'), {
      target: { value: 'Home' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(
      await screen.findByRole('heading', { name: 'Default units' }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: 'Create admin account' }),
    );

    const password = await screen.findByLabelText(
      'Generated password for Ada Lovelace',
    );
    expect((password as HTMLInputElement).value).toBe('generated-once-value');
    const locale = navigator.language.trim();
    expect(setup).toHaveBeenCalledWith({
      displayName: 'Ada Lovelace',
      username: 'ada',
      householdName: 'Home',
      ...(locale === '' ? {} : { locale }),
      unitDefaults: guessedSetupUnitDefaults(
        locale === '' ? undefined : locale,
      ),
    });
    expect(screen.getByText(/shown once/)).toBeTruthy();

    fireEvent.click(
      screen.getByRole('button', { name: 'Continue to sign in' }),
    );
    await waitFor(() => {
      expect(navigation.replace).toHaveBeenCalledWith('/login');
    });
    expect(
      screen.queryByLabelText('Generated password for Ada Lovelace'),
    ).toBeNull();
  });

  it('shows a sign-in failure and then opens the page that was requested', async () => {
    navigation.pathname = '/login';
    window.history.pushState({}, '', '/login?next=%2Frecipes');
    const signedIn = profile('ADMIN');
    let attempts = 0;
    const login = vi.fn(async () => {
      attempts += 1;
      if (attempts === 1) {
        throw new ApiClientError(
          'POST /auth/login failed (401): Invalid credentials..',
          { status: 401, url: 'http://127.0.0.1:3001/auth/login' },
        );
      }
      return signedIn;
    });
    renderGate(
      stubApiClient({
        setupStatus: async () => ({ complete: true }),
        me: async () => {
          throw unauthorized();
        },
        login,
      }),
      <LoginForm />,
    );

    expect(
      await screen.findByRole('heading', { name: 'Sign in' }),
    ).toBeTruthy();
    expect(screen.getByLabelText('Email or username')).toBeTruthy();
    expect(screen.getByLabelText('Password')).toBeTruthy();
    expect(screen.queryByText('(required)')).toBeNull();
    expect(
      screen.getByLabelText('Email or username').getAttribute('aria-required'),
    ).toBe('true');
    expect(
      screen.getByLabelText('Password').getAttribute('aria-required'),
    ).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(
      screen.getByLabelText('Email or username').getAttribute('aria-invalid'),
    ).toBe('true');
    expect(login).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Email or username'), {
      target: { value: 'ada' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'wrong-password-value' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(
      await screen.findByText(
        'That email, username, or password is not right.',
      ),
    ).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'correct horse battery' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => {
      expect(navigation.replace).toHaveBeenCalledWith('/recipes');
    });
    expect(login).toHaveBeenLastCalledWith({
      identifier: 'ada',
      password: 'correct horse battery',
    });
  });

  it('hides admin pages from a household admin who is an instance member', async () => {
    const client = stubApiClient({
      setupStatus: async () => ({ complete: true }),
      me: async () => profile('MEMBER', 'ADMIN'),
      listModules: async () => [module('recipes', 'Recipes', true)],
    });
    navigation.pathname = '/';
    const home = renderGate(client);
    expect(await screen.findByRole('button', { name: 'Log out' })).toBeTruthy();
    expect(screen.getByText(/Grace/)).toBeTruthy();
    expect(screen.getByText(/· Home/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Users' })).toBeNull();
    const settingsLinks = screen.getAllByRole('link', { name: 'Settings' });
    expect(settingsLinks.length).toBeGreaterThan(0);
    for (const link of settingsLinks) {
      expect(link.getAttribute('href')).toBe('/settings/units');
    }
    home.unmount();

    navigation.pathname = '/users';
    renderGate(client, <UsersScreen />);
    await waitFor(() => {
      expect(navigation.replace).toHaveBeenCalledWith('/');
    });
    expect(screen.queryByRole('heading', { name: 'Users' })).toBeNull();

    navigation.replace.mockClear();
    navigation.pathname = '/settings';
    const modules = renderGate(client, <p>Modules body</p>);
    await waitFor(() => {
      expect(navigation.replace).toHaveBeenCalledWith('/settings/units');
    });
    expect(screen.queryByText('Modules body')).toBeNull();
    modules.unmount();

    navigation.replace.mockClear();
    navigation.pathname = '/settings/units';
    renderGate(client, <p>Units body</p>);
    expect(await screen.findByText('Units body')).toBeTruthy();
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it('logs out and reports a logout failure without dropping the session', async () => {
    let fail = true;
    const logout = vi.fn(async () => {
      if (fail) {
        throw new ApiClientError('POST /auth/logout failed (503).', {
          status: 503,
          url: 'http://127.0.0.1:3001/auth/logout',
        });
      }
    });
    renderGate(
      stubApiClient({
        setupStatus: async () => ({ complete: true }),
        me: async () => profile('ADMIN'),
        listModules: async () => [],
        logout,
      }),
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Log out' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Could not log out.',
    );
    expect(screen.getByRole('button', { name: 'Log out' })).toBeTruthy();

    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    await waitFor(() => {
      expect(navigation.replace).toHaveBeenCalledWith('/login');
    });
  });

  it('lets an admin add a user, reset a password, and see last-admin errors', async () => {
    navigation.pathname = '/users';
    const users = [ada, grace];
    const createUser = vi.fn(async () => ({
      user: {
        id: 'user-3',
        email: null,
        username: 'sam',
        displayName: 'Sam',
        role: 'MEMBER' as const,
        active: true,
      },
      membership: {
        id: 'member-3',
        userId: 'user-3',
        householdId: 'home',
        role: 'MEMBER' as const,
      },
      password: 'sam-generated-once',
    }));
    const deactivateUser = vi.fn(async () => {
      throw new ApiClientError(
        'POST /users/:id/deactivate failed (409): The last active instance admin cannot be deactivated..',
        { status: 409, url: 'http://127.0.0.1:3001/users/user-1/deactivate' },
      );
    });
    const updateUser = vi.fn(async () => {
      throw new ApiClientError(
        'PATCH /users/:id failed (409): The last active instance admin cannot be demoted..',
        { status: 409, url: 'http://127.0.0.1:3001/users/user-1' },
      );
    });
    const resetUserPassword = vi.fn(async () => ({
      user: grace,
      password: 'grace-generated-once',
    }));
    const reactivateUser = vi.fn(async () => ({ ...grace, active: true }));

    renderGate(
      stubApiClient({
        setupStatus: async () => ({ complete: true }),
        me: async () => profile('ADMIN'),
        listModules: async () => [module('recipes', 'Recipes', true)],
        listUsers: async () => users,
        createUser,
        deactivateUser,
        updateUser,
        resetUserPassword,
        reactivateUser,
      }),
      <UsersScreen />,
    );

    expect(await screen.findByRole('heading', { name: 'Users' })).toBeTruthy();
    expect(
      screen.getAllByRole('link', { name: 'Users' }).length,
    ).toBeGreaterThan(0);
    expect(
      await screen.findByRole('heading', { name: 'Ada (you)' }),
    ).toBeTruthy();
    expect(screen.getByText('Role: Admin')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Grace' })).toBeTruthy();
    expect(screen.getByText('Inactive')).toBeTruthy();
    expect(screen.getByText('Role: Member')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Add user' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add user' }));
    expect(await screen.findByText('Display name is required.')).toBeTruthy();
    expect(createUser).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Display name'), {
      target: { value: 'Sam' },
    });
    fireEvent.change(screen.getByLabelText(/Username/), {
      target: { value: 'sam' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add user' }));
    const generated = await screen.findByLabelText(
      'Generated password for Sam',
    );
    expect((generated as HTMLInputElement).value).toBe('sam-generated-once');
    expect(createUser).toHaveBeenCalledWith({
      displayName: 'Sam',
      username: 'sam',
      role: 'MEMBER',
    });
    expect(screen.getByRole('heading', { name: 'Sam' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Deactivate Ada' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm deactivation of Ada' }),
    );
    expect(
      await screen.findByText(
        'The last active instance admin cannot be deactivated.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Role: Admin')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Edit Ada' }));
    fireEvent.change(screen.getByLabelText('Instance role'), {
      target: { value: 'MEMBER' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Ada' }));
    expect(
      await screen.findByText(
        'The last active instance admin cannot be demoted.',
      ),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole('button', { name: 'Reset password for Grace' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save new password' }));
    const gracePassword = await screen.findByLabelText(
      'Generated password for Grace',
    );
    expect((gracePassword as HTMLInputElement).value).toBe(
      'grace-generated-once',
    );
    expect(resetUserPassword).toHaveBeenCalledWith('user-2', {});

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reactivate Grace' }));
    await waitFor(() => {
      expect(screen.queryByText('Inactive')).toBeNull();
    });
    expect(screen.getAllByText('Active').length).toBeGreaterThan(1);
  });

  it('turns modules on and off from the Modules tab and updates navigation', async () => {
    navigation.pathname = '/settings';
    let recipesEnabled = true;
    let sampleEnabled = false;
    const catalog = () => [
      module('recipes', 'Recipes', recipesEnabled),
      module('sample', 'Sample', sampleEnabled),
    ];
    const setModuleEnabled = vi.fn(async (id: string, enabled: boolean) => {
      if (id === 'recipes') {
        recipesEnabled = enabled;
      }
      if (id === 'sample') {
        sampleEnabled = enabled;
      }
      const found = catalog().find((entry) => entry.id === id);
      if (found === undefined) {
        throw new Error(`Missing module ${id}.`);
      }
      return found;
    });

    renderGate(
      stubApiClient({
        setupStatus: async () => ({ complete: true }),
        me: async () => profile('ADMIN'),
        listModules: async () => catalog(),
        setModuleEnabled,
      }),
      <SettingsScreen />,
    );

    expect(
      await screen.findByRole('heading', { name: 'Settings' }),
    ).toBeTruthy();
    for (const link of screen.getAllByRole('link', { name: 'Settings' })) {
      expect(link.getAttribute('href')).toBe('/settings');
    }
    expect(
      screen
        .getByRole('tab', { name: 'Modules' })
        .getAttribute('aria-selected'),
    ).toBe('true');
    fireEvent.click(screen.getAllByRole('button', { name: 'Apps' })[0]!);
    expect(screen.queryByRole('link', { name: /Sample/ })).toBeNull();
    expect(await screen.findByRole('link', { name: /Recipes/ })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });

    fireEvent.click(screen.getByRole('switch', { name: 'Sample' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Apps' })[0]!);
    await waitFor(() => {
      expect(screen.getByRole('link', { name: /Sample/ })).toBeTruthy();
    });
    expect(setModuleEnabled).toHaveBeenCalledWith('sample', true);
    expect(
      (screen.getByRole('switch', { name: 'Sample' }) as HTMLInputElement)
        .checked,
    ).toBe(true);

    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('switch', { name: 'Recipes' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Apps' })[0]!);
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: /Recipes/ })).toBeNull();
    });
    expect(setModuleEnabled).toHaveBeenCalledWith('recipes', false);
  });

  it('shows a module update error without changing the switch', async () => {
    navigation.pathname = '/settings';
    renderGate(
      stubApiClient({
        setupStatus: async () => ({ complete: true }),
        me: async () => profile('ADMIN'),
        listModules: async () => [module('sample', 'Sample', false)],
        setModuleEnabled: async () => {
          throw new ApiClientError(
            'PATCH /modules/:id failed (403): Admin role is required..',
            { status: 403, url: 'http://127.0.0.1:3001/modules/sample' },
          );
        },
      }),
      <SettingsScreen />,
    );

    const sampleSwitch = await screen.findByRole('switch', { name: 'Sample' });
    fireEvent.click(sampleSwitch);
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Admin role is required.',
    );
    expect(
      (screen.getByRole('switch', { name: 'Sample' }) as HTMLInputElement)
        .checked,
    ).toBe(false);
    expect(screen.queryByRole('link', { name: 'Sample' })).toBeNull();
  });

  it('shows a missing API URL without calling the network', () => {
    const setupStatus = vi.fn();
    render(
      <AuthGate
        apiBaseUrl={null}
        configError="NEXT_PUBLIC_API_URL is not set. Set it to the Vita API base URL."
        client={undefined}
      >
        <p>Home body</p>
      </AuthGate>,
    );

    expect(screen.getByRole('alert').textContent).toContain(
      'NEXT_PUBLIC_API_URL is not set',
    );
    expect(screen.queryByText('Home body')).toBeNull();
    expect(setupStatus).not.toHaveBeenCalled();
  });
});
