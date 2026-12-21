import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ModulesContext } from '../components/modules-context';
import { stubApiClient } from '../test/stub-api-client';
import HomePage from './page';

describe('HomePage', () => {
  it('renders the dashboard from the widget registry', async () => {
    const client = stubApiClient({
      listWidgets: async () => [
        {
          id: 'sample.notes',
          moduleId: 'sample',
          title: 'Sample notes',
          description: 'Reference notes.',
          icon: 'box',
          sizes: ['md'],
          configSchema: {},
          defaultConfig: {},
          configVersion: 1,
          permission: 'sample:read',
        },
      ],
      loadWidgetData: async () => ({
        id: 'sample.notes',
        moduleId: 'sample',
        state: 'ready',
        rows: [{ id: '1', title: 'Loaf', snippet: null }],
        message:
          'Pantry is turned off, so this widget leaves out pantry counts.',
        config: {},
        configVersion: 1,
        configDiscarded: false,
      }),
    });
    render(
      <ModulesContext.Provider
        value={{
          modules: [],
          errorMessage: null,
          loading: false,
          reload: () => undefined,
          applyModule: () => undefined,
          client,
        }}
      >
        <HomePage />
      </ModulesContext.Provider>,
    );

    expect(await screen.findByRole('heading', { name: 'Home' })).toBeTruthy();
    expect(await screen.findByText('Loaf')).toBeTruthy();
    expect(screen.getByText(/Pantry is turned off/)).toBeTruthy();
  });
});
