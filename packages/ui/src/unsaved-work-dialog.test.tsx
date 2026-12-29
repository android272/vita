import { fireEvent, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { UnsavedWorkDialog } from './unsaved-work-dialog.js';

describe('UnsavedWorkDialog', () => {
  it('asks to save, focuses Stay, and keeps Stay, Discard, and Save', async () => {
    const user = userEvent.setup();
    const onStay = vi.fn();
    const onDiscard = vi.fn();
    const onSave = vi.fn();
    render(
      <UnsavedWorkDialog
        open
        canSave
        onStay={onStay}
        onDiscard={onDiscard}
        onSave={onSave}
      />,
    );

    const dialog = await screen.findByRole('dialog', { name: 'Save changes?' });
    expect(dialog.parentElement?.className).toContain('items-center');
    expect(
      screen.getByText(
        'You have unsaved changes. Do you want to save them before leaving?',
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close dialog' })).toBeNull();

    const buttons = screen.getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual([
      'Discard',
      'Stay',
      'Save',
    ]);
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Stay' }),
    );

    await user.keyboard('{Enter}');
    expect(onStay).toHaveBeenCalledOnce();
    expect(onDiscard).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('treats Escape and the backdrop as Stay', async () => {
    const user = userEvent.setup();
    const onStay = vi.fn();
    const onDiscard = vi.fn();
    render(
      <UnsavedWorkDialog
        open
        canSave
        onStay={onStay}
        onDiscard={onDiscard}
        onSave={() => undefined}
      />,
    );

    await screen.findByRole('dialog', { name: 'Save changes?' });
    await user.keyboard('{Escape}');
    expect(onStay).toHaveBeenCalledOnce();
    expect(onDiscard).not.toHaveBeenCalled();

    const dialog = screen.getByRole('dialog', { name: 'Save changes?' });
    fireEvent.mouseDown(dialog.parentElement as HTMLElement);
    expect(onStay).toHaveBeenCalledTimes(2);
    expect(onDiscard).not.toHaveBeenCalled();
  });

  it('offers only Discard and Stay when the source cannot save', async () => {
    render(
      <UnsavedWorkDialog
        open
        onStay={() => undefined}
        onDiscard={() => undefined}
      />,
    );

    expect(
      await screen.findByRole('dialog', { name: 'Save changes?' }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'You have unsaved changes. Do you want to discard them before leaving?',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Discard' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Stay' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Stay' }),
    );
  });

  it('shows a pending Save and ignores Stay while saving', async () => {
    const user = userEvent.setup();
    const onStay = vi.fn();
    render(
      <UnsavedWorkDialog
        open
        canSave
        pending
        onStay={onStay}
        onDiscard={() => undefined}
        onSave={() => undefined}
      />,
    );

    const save = await screen.findByRole('button', { name: 'Save' });
    expect(save.getAttribute('aria-busy')).toBe('true');
    expect(save).toHaveProperty('disabled', true);
    await user.keyboard('{Escape}');
    expect(onStay).not.toHaveBeenCalled();
  });
});
