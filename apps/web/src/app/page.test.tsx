import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import HomePage from './page';

describe('HomePage', () => {
  it('renders the kitchen home', () => {
    render(<HomePage />);

    expect(screen.getByRole('heading', { name: 'Vita' })).toBeTruthy();
    expect(screen.getByText('Your kitchen, on your own server.')).toBeTruthy();
    expect(
      screen.getByText(
        'Recipes, the pantry, meal planning, shopping lists, and the food log live in the navigation.',
      ),
    ).toBeTruthy();
  });
});
