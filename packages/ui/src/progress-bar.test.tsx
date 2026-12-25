import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProgressBar } from './progress-bar.js';

describe('ProgressBar', () => {
  it('exposes an accessible determinate progress bar', () => {
    render(<ProgressBar value={75} label="Foundation Foods import progress" />);

    const bar = screen.getByRole('progressbar', {
      name: 'Foundation Foods import progress',
    });
    expect(bar.getAttribute('aria-valuenow')).toBe('75');
    expect(bar.getAttribute('aria-valuemin')).toBe('0');
    expect(bar.getAttribute('aria-valuemax')).toBe('100');
  });

  it('clamps values outside 0 to 100', () => {
    const { rerender } = render(
      <ProgressBar value={-4} label="Queued import" />,
    );
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe(
      '0',
    );
    rerender(<ProgressBar value={140} label="Queued import" />);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe(
      '100',
    );
  });
});
