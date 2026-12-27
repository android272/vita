import { render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { SetupInput, SetupResult } from '@vita/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubApiClient } from '../test/stub-api-client';
import { SetupForm } from './setup-form';
import { VitaContext } from './vita-context';

const originalLanguage = navigator.language;

const created: SetupResult = {
  user: {
    id: 'user-1',
    email: null,
    username: 'ada',
    displayName: 'Ada Lovelace',
    role: 'ADMIN',
    active: true,
  },
  household: { id: 'home', name: 'Home' },
  membership: {
    id: 'member-1',
    userId: 'user-1',
    householdId: 'home',
    role: 'ADMIN',
  },
  password: 'generated-once-value',
};

function stubLanguage(language: string): void {
  Object.defineProperty(navigator, 'language', {
    configurable: true,
    get: () => language,
  });
}

function renderSetup(setup: (input: SetupInput) => Promise<SetupResult>) {
  const continueAfterSetup = vi.fn();
  render(
    <VitaContext.Provider
      value={{
        client: stubApiClient({ setup }),
        profile: null,
        signIn: () => undefined,
        refreshProfile: async () => undefined,
        logout: async () => undefined,
        continueAfterSetup,
      }}
    >
      <SetupForm />
    </VitaContext.Provider>,
  );
  return { continueAfterSetup };
}

async function fillAccount(
  user: ReturnType<typeof userEvent.setup>,
): Promise<void> {
  await user.type(screen.getByLabelText('Display name'), 'Ada Lovelace');
  await user.type(screen.getByLabelText('Username'), 'ada');
  await user.type(screen.getByLabelText('Household name'), 'Home');
  await user.click(screen.getByRole('button', { name: 'Continue' }));
}

function dimensionButton(label: string): HTMLElement {
  return within(screen.getByRole('group', { name: 'Default units' })).getByRole(
    'button',
    { name: label },
  );
}

describe('setup unit defaults', () => {
  beforeEach(() => {
    document.title = 'Vita';
  });

  afterEach(() => {
    stubLanguage(originalLanguage);
  });

  it('pre-selects imperial units from a US locale and notes the region guess', async () => {
    const user = userEvent.setup();
    stubLanguage('en-US');
    const setup = vi.fn(async () => created);
    renderSetup(setup);

    await fillAccount(user);

    expect(
      await screen.findByRole('heading', { name: 'Default units' }),
    ).toBeTruthy();
    expect(
      screen.getByText('These defaults were guessed from your region (en-US).'),
    ).toBeTruthy();
    expect(
      screen
        .getByRole('button', { name: 'Set all to Imperial, selected' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    expect(dimensionButton('Volume').textContent).toContain('Imperial');
    expect(dimensionButton('Weight').textContent).toContain('Imperial');
    expect(dimensionButton('Length').textContent).toContain('Imperial');
    expect(setup).not.toHaveBeenCalled();
  });

  it('pre-selects metric units from a non-imperial locale', async () => {
    const user = userEvent.setup();
    stubLanguage('fr-FR');
    renderSetup(async () => created);

    await fillAccount(user);

    expect(
      await screen.findByText(
        'These defaults were guessed from your region (fr-FR).',
      ),
    ).toBeTruthy();
    expect(
      screen
        .getByRole('button', { name: 'Set all to Metric, selected' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    expect(dimensionButton('Volume').textContent).toContain('Metric');
    expect(dimensionButton('Weight').textContent).toContain('Metric');
    expect(dimensionButton('Length').textContent).toContain('Metric');
  });

  it('saves customized volume, weight, and length from the keyboard', async () => {
    const user = userEvent.setup();
    stubLanguage('en-US');
    const setup = vi.fn(async () => created);
    renderSetup(setup);

    await fillAccount(user);
    expect(
      await screen.findByRole('heading', { name: 'Default units' }),
    ).toBeTruthy();

    dimensionButton('Volume').focus();
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Enter}');
    expect(dimensionButton('Volume').textContent).toContain('Metric');
    expect(dimensionButton('Weight').textContent).toContain('Imperial');
    expect(dimensionButton('Length').textContent).toContain('Imperial');
    expect(
      screen.queryByRole('button', { name: 'Set all to Imperial, selected' }),
    ).toBeNull();

    screen.getByRole('button', { name: 'Set all to Metric' }).focus();
    await user.keyboard('{Enter}');
    expect(dimensionButton('Volume').textContent).toContain('Metric');
    expect(dimensionButton('Weight').textContent).toContain('Metric');
    expect(dimensionButton('Length').textContent).toContain('Metric');

    dimensionButton('Weight').focus();
    await user.keyboard('{ArrowUp}');
    await user.keyboard('{Enter}');
    expect(dimensionButton('Weight').textContent).toContain('Imperial');

    await user.click(
      screen.getByRole('button', { name: 'Create admin account' }),
    );

    await waitFor(() => {
      expect(setup).toHaveBeenCalledWith({
        displayName: 'Ada Lovelace',
        username: 'ada',
        householdName: 'Home',
        locale: 'en-US',
        unitDefaults: {
          volume: 'METRIC',
          weight: 'IMPERIAL',
          length: 'METRIC',
        },
      });
    });
    expect(
      await screen.findByText(
        'Default units saved: Volume Metric, Weight Imperial, Length Metric.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByLabelText('Generated password for Ada Lovelace'),
    ).toBeTruthy();
  });

  it('keeps the guessed defaults when the admin continues without changes', async () => {
    const user = userEvent.setup();
    stubLanguage('my-MM');
    const setup = vi.fn(async () => created);
    renderSetup(setup);

    await fillAccount(user);
    await user.click(
      await screen.findByRole('button', { name: 'Create admin account' }),
    );

    await waitFor(() => {
      expect(setup).toHaveBeenCalledWith({
        displayName: 'Ada Lovelace',
        username: 'ada',
        householdName: 'Home',
        locale: 'my-MM',
        unitDefaults: {
          volume: 'IMPERIAL',
          weight: 'IMPERIAL',
          length: 'IMPERIAL',
        },
      });
    });
    expect(
      await screen.findByText(
        'Default units saved: Volume Imperial, Weight Imperial, Length Imperial.',
      ),
    ).toBeTruthy();
  });

  it('returns to the account step without losing the entered names', async () => {
    const user = userEvent.setup();
    stubLanguage('en-GB');
    renderSetup(async () => created);

    await fillAccount(user);
    await user.click(await screen.findByRole('button', { name: 'Back' }));

    expect(
      await screen.findByRole('heading', { name: 'Set up Vita' }),
    ).toBeTruthy();
    expect(
      (screen.getByLabelText('Display name') as HTMLInputElement).value,
    ).toBe('Ada Lovelace');
    expect((screen.getByLabelText('Username') as HTMLInputElement).value).toBe(
      'ada',
    );
    expect(
      (screen.getByLabelText('Household name') as HTMLInputElement).value,
    ).toBe('Home');
  });
});
