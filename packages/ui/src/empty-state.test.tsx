import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EmptyState } from './empty-state.js';

describe('EmptyState', () => {
  it('shows the title and message', () => {
    render(
      <EmptyState
        title="No modules are enabled"
        message="Turn a module on for this household and it will appear in the navigation."
      />,
    );

    expect(screen.getByRole('status').textContent).toContain(
      'No modules are enabled',
    );
    expect(
      screen.getByText(
        'Turn a module on for this household and it will appear in the navigation.',
      ),
    ).toBeTruthy();
  });
});
