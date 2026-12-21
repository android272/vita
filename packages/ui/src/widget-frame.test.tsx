import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Dashboard } from './dashboard.js';
import { WidgetFrame } from './widget-frame.js';

describe('WidgetFrame', () => {
  it('renders loading, empty, error, restricted, and a disabled-module gap', () => {
    const { rerender } = render(
      <WidgetFrame
        title="Sample notes"
        status={{ kind: 'loading', label: 'Loading Sample notes' }}
      />,
    );
    expect(screen.getByText('Loading Sample notes')).toBeTruthy();

    rerender(
      <WidgetFrame
        title="Sample notes"
        status={{
          kind: 'empty',
          title: 'Nothing in Sample notes yet',
          message:
            'Pantry is turned off, so this widget leaves out pantry counts.',
        }}
      />,
    );
    expect(screen.getByText(/Pantry is turned off/)).toBeTruthy();

    rerender(
      <WidgetFrame
        title="Sample notes"
        status={{
          kind: 'error',
          title: 'Sample notes could not be loaded',
          message: 'The provider failed.',
          onRetry: () => undefined,
        }}
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain(
      'The provider failed.',
    );

    rerender(
      <WidgetFrame
        title="Sample notes"
        status={{
          kind: 'restricted',
          title: 'This widget is not available to you.',
          message: 'You cannot view these rows.',
        }}
      >
        <p>Hidden note</p>
      </WidgetFrame>,
    );
    expect(
      screen.getByText('This widget is not available to you.'),
    ).toBeTruthy();
    expect(screen.queryByText('Hidden note')).toBeNull();

    rerender(
      <WidgetFrame title="Sample notes" status={{ kind: 'ready' }}>
        <p>Loaf</p>
        <p>Pantry is turned off, so this widget leaves out pantry counts.</p>
      </WidgetFrame>,
    );
    expect(screen.getByText('Loaf')).toBeTruthy();
    expect(screen.getByText(/Pantry is turned off/)).toBeTruthy();
  });
});

describe('Dashboard', () => {
  it('keeps a ready widget when another widget fails', () => {
    render(
      <Dashboard
        loading={false}
        error={null}
        widgets={[
          {
            title: 'Meal plan',
            description: 'This week.',
            state: 'ready',
            message: null,
            rows: [{ id: '1', title: 'Monday soup', snippet: null }],
          },
          {
            title: 'Pantry',
            description: 'Stock.',
            state: 'error',
            message: 'Pantry could not be loaded.',
            rows: [],
          },
        ]}
      />,
    );
    expect(screen.getByText('Monday soup')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain(
      'Pantry could not be loaded.',
    );
  });
});
