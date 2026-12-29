import { fireEvent, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState, type FormEvent, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './button.js';
import { Dialog } from './dialog.js';
import { Form } from './form.js';
import { Input } from './field.js';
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
      screen.getByRole('button', { name: 'Cancel' }),
    );
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Delete oats' }),
    );
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Cancel' }),
    );

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Open dialog' }),
    );
  });

  it('centers the panel and keeps Cancel before the main action', async () => {
    render(<DialogHarness startOpen />);
    const dialog = await screen.findByRole('dialog', { name: 'Delete oats' });
    const backdrop = dialog.parentElement;
    expect(backdrop?.className).toContain('items-center');
    expect(backdrop?.className).toContain('justify-center');
    expect(backdrop?.className).toContain('p-4');
    expect(backdrop?.className).not.toContain('items-end');
    expect(dialog.className).toContain('overflow-y-auto');
    expect(dialog.className).toContain('max-h-[calc(100dvh-2rem)]');

    const buttons = screen.getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual([
      'Open dialog',
      'Cancel',
      'Delete oats',
    ]);
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    expect(screen.queryByText('Nothing to show.')).toBeNull();
  });

  it('dismisses from Cancel and the backdrop without confirming', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(<DialogHarness startOpen onConfirm={onConfirm} />);

    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onConfirm).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Open dialog' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete oats' });
    const backdrop = dialog.parentElement;
    expect(backdrop).toBeTruthy();
    fireEvent.mouseDown(backdrop as HTMLElement);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('lets a caller replace the action row', async () => {
    const user = userEvent.setup();
    const onStay = vi.fn();
    render(
      <Dialog
        open
        title="Save changes?"
        onClose={onStay}
        actionRow={
          <>
            <Button type="button" variant="secondary" onClick={onStay}>
              Stay
            </Button>
            <Button type="button">Save</Button>
          </>
        }
      >
        <p>You have unsaved changes.</p>
      </Dialog>,
    );

    expect(await screen.findByRole('button', { name: 'Stay' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Stay' }));
    expect(onStay).toHaveBeenCalledOnce();
  });

  it('submits a form from the action button and from Enter', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<FormDialogHarness onSubmit={onSubmit} />);

    const name = await screen.findByRole('textbox', { name: /List name/ });
    await user.click(screen.getByRole('button', { name: 'Create list' }));
    expect(onSubmit).toHaveBeenCalledOnce();

    onSubmit.mockClear();
    await user.click(name);
    await user.keyboard('{Enter}');
    expect(onSubmit).toHaveBeenCalledOnce();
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
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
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

function DialogHarness({
  startOpen = false,
  onConfirm,
}: {
  startOpen?: boolean;
  onConfirm?: () => void;
}): ReactElement {
  const [open, setOpen] = useState(startOpen);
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
        actions={
          <Button
            type="button"
            variant="danger"
            onClick={() => {
              onConfirm?.();
              setOpen(false);
            }}
          >
            Delete oats
          </Button>
        }
      />
    </>
  );
}

function FormDialogHarness({
  onSubmit,
}: {
  onSubmit: () => void;
}): ReactElement {
  return (
    <Dialog
      open
      title="New shopping list"
      onClose={() => undefined}
      actions={
        <Button type="submit" form="dialog-form-test">
          Create list
        </Button>
      }
    >
      <Form
        id="dialog-form-test"
        markerMode="none"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <Input
          id="dialog-form-name"
          label="List name"
          value="Pharmacy"
          required
          onChange={() => undefined}
        />
      </Form>
    </Dialog>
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
