import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Placeholder } from './placeholder.js';

describe('Placeholder', () => {
  it('renders the title and message', () => {
    render(
      <Placeholder title="Vita" message="Your kitchen, on your own server." />,
    );

    expect(screen.getByRole('heading', { name: 'Vita' })).toBeTruthy();
    expect(screen.getByText('Your kitchen, on your own server.')).toBeTruthy();
  });
});
