import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import {
  ApiClientError,
  type AuthProfile,
  type InstanceUnitSystemInput,
  type ModuleSummary,
  type ModuleUnitSystemDetail,
  type ModuleUnitSystemInput,
  type UnitSystem,
  type UnitSystemSettings,
} from '@vita/core';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PREVIEW_EXAMPLES,
  exampleConversion,
  withInstanceDimension,
  withInstancePreset,
  withModuleDimension,
  type UnitDimension,
} from '../lib/unit-settings';
import { stubApiClient } from '../test/stub-api-client';
import { ModulesContext } from './modules-context';
import { UnitSettingsScreen } from './unit-settings-screen';
import { VitaContext } from './vita-context';

const navigation = vi.hoisted(() => ({
  push: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/settings/units',
  useRouter: () => ({ push: navigation.push, replace: vi.fn() }),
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

interface PendingSave {
  input: InstanceUnitSystemInput;
  resolve: (value: UnitSystemSettings) => void;
  reject: (error: unknown) => void;
}

const volumeExample = PREVIEW_EXAMPLES[0]!;
const weightExample = PREVIEW_EXAMPLES[1]!;
const lengthExample = PREVIEW_EXAMPLES[2]!;
const metricVolume = exampleConversion('METRIC', volumeExample);
const imperialVolume = exampleConversion('IMPERIAL', volumeExample);
const metricWeight = exampleConversion('METRIC', weightExample);
const imperialWeight = exampleConversion('IMPERIAL', weightExample);
const metricLength = exampleConversion('METRIC', lengthExample);
const imperialLength = exampleConversion('IMPERIAL', lengthExample);

function profile(role: 'ADMIN' | 'MEMBER'): AuthProfile {
  const admin = role === 'ADMIN';
  const userId = admin ? 'user-admin' : 'user-member';
  return {
    user: {
      id: userId,
      email: null,
      username: admin ? 'ada' : 'grace',
      displayName: admin ? 'Ada' : 'Grace',
      role,
      active: true,
    },
    activeHousehold: { id: 'home', name: 'Home' },
    householdRole: admin ? 'MEMBER' : 'ADMIN',
    memberships: [
      {
        id: 'member-1',
        userId,
        householdId: 'home',
        role: admin ? 'MEMBER' : 'ADMIN',
      },
    ],
  };
}

function summary(id: string, name: string, enabled: boolean): ModuleSummary {
  return {
    id,
    name,
    description: `${name} description.`,
    version: '0.1.0',
    permissions: [],
    enabled,
  };
}

function metricSettings(): UnitSystemSettings {
  const defaults = {
    volume: 'METRIC' as const,
    weight: 'METRIC' as const,
    length: 'METRIC' as const,
  };
  return {
    instanceDefault: 'METRIC',
    defaults,
    modules: [
      {
        id: 'recipes',
        override: null,
        effective: 'METRIC',
        overrides: { volume: null, weight: null, length: null },
        effectiveSystems: { ...defaults },
      },
      {
        id: 'pantry',
        override: null,
        effective: 'METRIC',
        overrides: { volume: 'IMPERIAL', weight: null, length: null },
        effectiveSystems: {
          volume: 'IMPERIAL',
          weight: 'METRIC',
          length: 'METRIC',
        },
      },
    ],
  };
}

function renderUnits({
  role,
  settings = metricSettings(),
  modules = [
    summary('recipes', 'Recipes', true),
    summary('pantry', 'Pantry', false),
  ],
  getUnitSystem,
  setInstanceUnitDefaults,
  setModuleUnitDefaults,
}: {
  role: 'ADMIN' | 'MEMBER';
  settings?: UnitSystemSettings;
  modules?: ModuleSummary[];
  getUnitSystem?: () => Promise<UnitSystemSettings>;
  setInstanceUnitDefaults?: (
    input: InstanceUnitSystemInput,
  ) => Promise<UnitSystemSettings>;
  setModuleUnitDefaults?: (
    id: string,
    input: ModuleUnitSystemInput,
  ) => Promise<ModuleUnitSystemDetail>;
}) {
  const client = stubApiClient({
    getUnitSystem: getUnitSystem ?? (async () => settings),
    setInstanceUnitDefaults:
      setInstanceUnitDefaults ??
      (async () => {
        throw new Error('The test did not expect an instance unit update.');
      }),
    setModuleUnitDefaults:
      setModuleUnitDefaults ??
      (async () => {
        throw new Error('The test did not expect a module unit update.');
      }),
    listModules: async () => modules,
  });
  const signedIn = profile(role);
  return render(
    <VitaContext.Provider
      value={{
        client,
        profile: signedIn,
        signIn: () => undefined,
        refreshProfile: async () => undefined,
        logout: async () => undefined,
        continueAfterSetup: () => undefined,
      }}
    >
      <ModulesContext.Provider
        value={{
          modules,
          errorMessage: null,
          loading: false,
          reload: () => undefined,
          applyModule: () => undefined,
          client,
        }}
      >
        <UnitSettingsScreen />
      </ModulesContext.Provider>
    </VitaContext.Provider>,
  );
}

function previewText(): string {
  return (
    screen.getByRole('list', { name: 'Example conversions' }).textContent ?? ''
  );
}

function dimensionButton(groupName: string, label: string): HTMLElement {
  return within(screen.getByRole('group', { name: groupName })).getByRole(
    'button',
    { name: label },
  );
}

describe('unit settings', () => {
  beforeEach(() => {
    navigation.push.mockReset();
    document.title = 'Vita';
    expect(metricVolume).not.toBe(imperialVolume);
    expect(metricWeight).not.toBe(imperialWeight);
    expect(metricLength).not.toBe(imperialLength);
    expect(metricVolume).toContain('mL');
    expect(imperialVolume).toContain('cup');
    expect(metricWeight).toContain('g');
    expect(imperialWeight).toContain('lb');
    expect(metricLength).toContain('cm');
    expect(imperialLength).toContain('ft');
  });

  it('updates instance defaults from the keyboard and refreshes the preview', async () => {
    const user = userEvent.setup();
    const pending: PendingSave[] = [];
    let current = metricSettings();
    renderUnits({
      role: 'ADMIN',
      setInstanceUnitDefaults: (input) =>
        new Promise((resolve, reject) => {
          pending.push({ input, resolve, reject });
        }),
    });

    expect(
      await screen.findByRole('button', { name: /Set all to Metric/ }),
    ).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeTruthy();
    expect(document.title).toBe('Units · Vita');
    expect(
      screen.getByRole('tab', { name: 'Units' }).getAttribute('aria-selected'),
    ).toBe('true');
    expect(
      screen.getByRole('tab', { name: 'Modules' }).getAttribute('href'),
    ).toBe('/settings');
    expect(
      screen.getByRole('tab', { name: 'Units' }).getAttribute('href'),
    ).toBe('/settings/units');

    const defaults = screen.getByRole('group', { name: 'Instance defaults' });
    expect(
      within(defaults).getByRole('button', { name: 'Volume' }),
    ).toBeTruthy();
    expect(
      within(defaults).getByRole('button', { name: 'Weight' }),
    ).toBeTruthy();
    expect(
      within(defaults).getByRole('button', { name: 'Length' }),
    ).toBeTruthy();
    expect(screen.getByText('Turned off for the household.')).toBeTruthy();
    expect(previewText()).toContain(metricVolume);
    expect(previewText()).toContain(metricWeight);
    expect(previewText()).toContain(metricLength);

    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('tab', { name: 'Units' }),
    );
    await user.keyboard('{ArrowLeft}');
    expect(navigation.push).toHaveBeenCalledWith('/settings/nutrition');
    expect(document.activeElement).toBe(
      screen.getByRole('tab', { name: 'Nutrition' }),
    );

    screen.getByRole('tab', { name: 'Units' }).focus();
    await user.tab();
    expect(document.activeElement?.getAttribute('role')).toBe('tabpanel');
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Set all to Imperial' }),
    );
    await user.tab();
    await user.tab();
    expect(document.activeElement).toBe(
      dimensionButton('Instance defaults', 'Volume'),
    );

    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Enter}');
    expect(previewText()).toContain(imperialVolume);
    expect(previewText()).not.toContain(metricVolume);
    expect(previewText()).toContain(metricWeight);
    expect(previewText()).toContain(metricLength);
    expect(pending).toHaveLength(1);
    expect(pending[0]?.input).toEqual({ volumeUnitSystem: 'IMPERIAL' });
    expect(
      within(screen.getByRole('region', { name: 'Recipes' })).getByText(
        'Uses Imperial from the instance default.',
      ),
    ).toBeTruthy();

    current = withInstanceDimension(current, 'volume', 'IMPERIAL');
    pending[0]?.resolve(current);
    await waitFor(() => {
      expect(
        dimensionButton('Instance defaults', 'Volume').textContent,
      ).toContain('Imperial');
    });

    screen.getByRole('button', { name: 'Set all to Imperial' }).focus();
    await user.keyboard('{Enter}');
    expect(previewText()).toContain(imperialVolume);
    expect(previewText()).toContain(imperialWeight);
    expect(previewText()).toContain(imperialLength);
    expect(previewText()).not.toContain(metricWeight);
    expect(previewText()).not.toContain(metricLength);
    expect(pending[1]?.input).toEqual({ unitSystem: 'IMPERIAL' });
    current = withInstancePreset(current, 'IMPERIAL');
    pending[1]?.resolve(current);
    expect(
      await screen.findByRole('button', {
        name: 'Set all to Imperial, selected',
      }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole('button', { name: 'Set all to Metric' })
        .getAttribute('aria-pressed'),
    ).toBe('false');
  });

  it('sets and clears a module override from the keyboard', async () => {
    const user = userEvent.setup();
    const calls: Array<{ id: string; input: ModuleUnitSystemInput }> = [];
    let current = metricSettings();
    renderUnits({
      role: 'ADMIN',
      setModuleUnitDefaults: async (id, input) => {
        calls.push({ id, input });
        const dimension = dimensionOf(input);
        current = withModuleDimension(
          current,
          id,
          dimension.name,
          dimension.system,
        );
        const updated = current.modules.find((entry) => entry.id === id);
        if (updated === undefined) {
          throw new Error(`Missing module ${id}.`);
        }
        return {
          id,
          override: updated.override,
          instanceDefault: current.instanceDefault,
          effective: updated.effective,
          defaults: current.defaults,
          overrides: updated.overrides,
          effectiveSystems: updated.effectiveSystems,
        };
      },
    });

    const recipes = await screen.findByRole('region', { name: 'Recipes' });
    const recipesWeight = within(recipes).getByRole('button', {
      name: 'Weight',
    });
    recipesWeight.focus();
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(calls).toEqual([
        { id: 'recipes', input: { weightUnitSystem: 'IMPERIAL' } },
      ]);
    });
    expect(
      within(recipes).getByRole('button', { name: 'Weight' }).textContent,
    ).toContain('Imperial');
    expect(within(recipes).getAllByText('Set for this module.').length).toBe(1);

    const pantry = screen.getByRole('region', { name: 'Pantry' });
    const pantryVolume = within(pantry).getByRole('button', { name: 'Volume' });
    expect(pantryVolume.textContent).toContain('Imperial');
    pantryVolume.focus();
    await user.keyboard('{ArrowUp}');
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(calls[1]).toEqual({
        id: 'pantry',
        input: { volumeUnitSystem: null },
      });
    });
    expect(
      within(pantry).getByRole('button', { name: 'Volume' }).textContent,
    ).toContain('Inherit instance default');
    expect(
      within(pantry).getAllByText('Uses Metric from the instance default.')
        .length,
    ).toBe(3);
  });

  it('shows effective values to a member without edit controls', async () => {
    const user = userEvent.setup();
    renderUnits({ role: 'MEMBER' });

    expect(
      await screen.findByText(
        'Volume, weight, and length for this household. An instance admin can change them.',
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'Modules' })).toBeNull();
    expect(
      screen.getByRole('tab', { name: 'Units' }).getAttribute('aria-selected'),
    ).toBe('true');
    expect(screen.queryByRole('button', { name: /Set all to/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Volume' })).toBeNull();
    expect(screen.queryByRole('listbox')).toBeNull();

    const defaults = screen.getByRole('group', { name: 'Instance defaults' });
    expect(termText(defaults, 'Volume')).toBe('Metric');
    expect(termText(defaults, 'Weight')).toBe('Metric');
    expect(termText(defaults, 'Length')).toBe('Metric');

    const recipes = screen.getByRole('region', { name: 'Recipes' });
    expect(termText(recipes, 'Volume')).toContain('Metric');
    expect(termText(recipes, 'Volume')).toContain(
      'Inherited from the instance default',
    );
    const pantry = screen.getByRole('region', { name: 'Pantry' });
    expect(termText(pantry, 'Volume')).toContain('Imperial');
    expect(termText(pantry, 'Volume')).toContain('Set for this module');
    expect(termText(pantry, 'Weight')).toContain(
      'Inherited from the instance default',
    );
    expect(previewText()).toContain(metricVolume);
    expect(previewText()).toContain(metricWeight);
    expect(previewText()).toContain(metricLength);

    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('tab', { name: 'Units' }),
    );
    await user.tab();
    expect(document.activeElement?.getAttribute('role')).toBe('tabpanel');
  });

  it('restores the preview when a save fails', async () => {
    const user = userEvent.setup();
    let rejectSave: (error: unknown) => void = () => undefined;
    renderUnits({
      role: 'ADMIN',
      setInstanceUnitDefaults: () =>
        new Promise((_resolve, reject) => {
          rejectSave = reject;
        }),
    });

    const defaults = await screen.findByRole('group', {
      name: 'Instance defaults',
    });
    const length = within(defaults).getByRole('button', { name: 'Length' });
    length.focus();
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Enter}');
    expect(previewText()).toContain(imperialLength);
    expect(previewText()).not.toContain(metricLength);

    rejectSave(
      new ApiClientError(
        'PATCH /settings/unit-system failed (403): Admin role is required.',
        { status: 403, url: 'http://127.0.0.1:3001/settings/unit-system' },
      ),
    );
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Admin role is required.',
    );
    expect(previewText()).toContain(metricLength);
    expect(previewText()).not.toContain(imperialLength);
    expect(length.textContent).toContain('Metric');
  });

  it('explains a load failure and retries', async () => {
    let fail = true;
    renderUnits({
      role: 'ADMIN',
      getUnitSystem: async () => {
        if (fail) {
          throw new ApiClientError(
            'GET /settings/unit-system failed (503): The unit settings could not be read.',
            {
              status: 503,
              url: 'http://127.0.0.1:3001/settings/unit-system',
            },
          );
        }
        return metricSettings();
      },
    });

    expect((await screen.findByRole('alert')).textContent).toContain(
      'The unit settings could not be read.',
    );
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('button', { name: /Set all to Imperial/ }),
    ).toBeTruthy();
  });
});

function termText(root: HTMLElement, name: string): string {
  const term = within(root).getByText(name, { selector: 'dt' });
  const value = term.nextElementSibling;
  if (value === null || value.tagName !== 'DD') {
    throw new Error(`${name} is missing its value.`);
  }
  return value.textContent ?? '';
}

function dimensionOf(input: ModuleUnitSystemInput): {
  name: UnitDimension;
  system: UnitSystem | null;
} {
  if ('volumeUnitSystem' in input && input.volumeUnitSystem !== undefined) {
    return { name: 'volume', system: input.volumeUnitSystem };
  }
  if ('weightUnitSystem' in input && input.weightUnitSystem !== undefined) {
    return { name: 'weight', system: input.weightUnitSystem };
  }
  if ('lengthUnitSystem' in input && input.lengthUnitSystem !== undefined) {
    return { name: 'length', system: input.lengthUnitSystem };
  }
  throw new Error('Module unit update did not name a dimension.');
}
