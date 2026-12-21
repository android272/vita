import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { X } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './button.js';
import { IconButton } from './icon-button.js';

describe('Button', () => {
  it('activates from the keyboard and ignores a disabled button', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Save recipe</Button>);

    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Save recipe' }),
    );
    await user.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledOnce();

    rerender(
      <Button disabled onClick={onClick}>
        Save recipe
      </Button>,
    );
    await user.click(screen.getByRole('button', { name: 'Save recipe' }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('keeps a danger action named in text and at least 44 CSS pixels', () => {
    render(<Button variant="danger">Delete recipe</Button>);
    const button = screen.getByRole('button', { name: 'Delete recipe' });
    expect(button.className).toContain('min-h-[44px]');
    expect(button.className).toContain('min-w-[44px]');
    expect(button.className).toContain('text-danger');
    expect(button.textContent).toContain('Delete recipe');
  });
});

describe('IconButton', () => {
  it('names the control, hides the icon, and activates from the keyboard', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<IconButton label="Close pantry" icon={X} onClick={onClick} />);

    const button = screen.getByRole('button', { name: 'Close pantry' });
    expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(button.className).toContain('h-[44px]');
    expect(button.className).toContain('w-[44px]');
    await user.tab();
    await user.keyboard(' ');
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('does not activate while pending', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <IconButton label="Close pantry" icon={X} pending onClick={onClick} />,
    );

    const button = screen.getByRole('button', { name: 'Close pantry' });
    expect(button.getAttribute('aria-busy')).toBe('true');
    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});
