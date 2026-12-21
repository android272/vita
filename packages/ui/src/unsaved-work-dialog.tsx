import type { ReactElement } from 'react';
import { Overlay } from './overlay.js';

export type UnsavedWorkReason = 'switch' | 'close' | 'navigate';

export interface UnsavedWorkDialogProps {
  open: boolean;
  reason: UnsavedWorkReason;
  onStay: () => void;
  onDiscard: () => void;
}

const COPY: Record<
  UnsavedWorkReason,
  { title: string; message: string; discard: string }
> = {
  switch: {
    title: 'Discard unsaved work and switch apps?',
    message:
      'This module has changes that are not saved. Stay here, or discard them and switch.',
    discard: 'Discard and switch',
  },
  close: {
    title: 'Close this workspace?',
    message:
      'Closing a workspace is not the same as switching apps. Unsaved changes in this module will be discarded.',
    discard: 'Close workspace',
  },
  navigate: {
    title: 'Discard unsaved work?',
    message:
      'You have changes that are not saved. Stay on this page, or discard them and continue.',
    discard: 'Discard unsaved work',
  },
};

/**
 * Asks before the shell discards unsaved work.
 * Escape stays. It does not discard.
 */
export function UnsavedWorkDialog({
  open,
  reason,
  onStay,
  onDiscard,
}: UnsavedWorkDialogProps): ReactElement | null {
  const copy = COPY[reason];
  return (
    <Overlay open={open} title={copy.title} onClose={onStay} closeOnEscape>
      <p>{copy.message}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          data-autofocus
          className="inline-flex min-h-12 items-center rounded-lg bg-foreground px-4 font-medium text-background"
          onClick={onStay}
        >
          Stay
        </button>
        <button
          type="button"
          className="inline-flex min-h-12 items-center rounded-lg border border-line px-4"
          onClick={onDiscard}
        >
          {copy.discard}
        </button>
      </div>
    </Overlay>
  );
}
