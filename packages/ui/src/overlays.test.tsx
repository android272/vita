import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './button.js';
import { Dialog } from './dialog.js';
import { Sheet } from './sheet.js';
import { Toast, ToastRegion } from './toast.js';

describe('Dialog', () => {
  it('traps focus and closes from Escape', async () => {
    const user = userEvent.setup();
    render(<DialogHarness />);

    await user.click(screen.getByRole('button', { name: 'Open dialog' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete oats' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(screen.getByRole('alert').textContent).toContain('meal plan');
    expect(document.activeElement).toBe(dialog);

    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Keep' }),
    );
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Close' }),
    );
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Keep' }),
    );

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Open dialog' }),
    );
  });

  it('shows an empty dialog', async () => {
    const user = userEvent.setup();
    render(
      <Dialog open title="Notes" onClose={() => undefined}>
        {undefined}
      </Dialog>,
    );
    expect(await screen.findByRole('status')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain(
      'Nothing to show.',
    );
    await user.keyboard('{Escape}');
  });
});

describe('Sheet', () => {
  it('closes from Escape and shows an error', async () => {
    const user = userEvent.setup();
    render(<SheetHarness />);

    await user.click(screen.getByRole('button', { name: 'Open sheet' }));
    const sheet = await screen.findByRole('dialog', { name: 'Filters' });
    expect(sheet.className).toContain('h-dvh');
    expect(sheet.className).toContain('overflow-hidden');
    expect(screen.getByRole('alert').textContent).toContain('Filters failed.');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Open sheet' }),
    );
  });

  it('shows an empty sheet', async () => {
    render(<Sheet open title="Filters" onClose={() => undefined} />);
    expect((await screen.findByRole('status')).textContent).toContain(
      'Nothing to show.',
    );
  });
});

describe('Toast', () => {
  it('dismisses an error from the keyboard', async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();
    render(
      <Toast
        title="Save failed"
        message="Could not save the recipe."
        tone="danger"
        onDismiss={onDismiss}
      />,
    );

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Could not save the recipe.');
    expect(alert.querySelector('svg')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    const dismiss = screen.getByRole('button', { name: 'Dismiss Save failed' });
    dismiss.focus();
    await user.keyboard('{Enter}');
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it('shows an empty notification region', () => {
    render(<ToastRegion />);
    expect(screen.getByRole('status').textContent).toContain(
      'No notifications.',
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

function DialogHarness(): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open dialog
      </button>
      <Dialog
        open={open}
        title="Delete oats"
        description="This removes the recipe."
        error="The recipe is in a meal plan."
        onClose={() => setOpen(false)}
      >
        <Button
          type="button"
          variant="secondary"
          onClick={() => setOpen(false)}
        >
          Keep
        </Button>
      </Dialog>
    </>
  );
}

function SheetHarness(): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open sheet
      </button>
      <Sheet
        open={open}
        title="Filters"
        error="Filters failed."
        onClose={() => setOpen(false)}
      >
        <p>Aisle</p>
      </Sheet>
    </>
  );
}
