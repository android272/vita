import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LoadingState } from './loading-state.js';

describe('LoadingState', () => {
  it('exposes a status message', () => {
    render(<LoadingState label="Loading modules" />);

    expect(screen.getByRole('status').textContent).toBe('Loading modules');
  });
});
