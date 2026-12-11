import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ErrorState } from './error-state.js';

describe('ErrorState', () => {
  it('shows the message and retries when asked', () => {
    const onRetry = vi.fn();
    render(
      <ErrorState
        title="Could not load modules"
        message="GET /modules failed (503)."
        onRetry={onRetry}
      />,
    );

    expect(screen.getByRole('alert').textContent).toContain(
      'GET /modules failed (503).',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('omits the retry button when there is nothing to retry', () => {
    render(
      <ErrorState title="Could not load modules" message="The API is down." />,
    );

    expect(screen.queryByRole('button')).toBeNull();
  });
});
