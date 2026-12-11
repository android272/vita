import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import HomePage from './page';

describe('HomePage', () => {
  it('renders the Vita placeholder', () => {
    render(<HomePage />);

    expect(screen.getByRole('heading', { name: 'Vita' })).toBeTruthy();
    expect(screen.getByText('Your kitchen, on your own server.')).toBeTruthy();
    expect(
      screen.getByText('Placeholder home page for the Phase 1 web app.'),
    ).toBeTruthy();
  });
});
