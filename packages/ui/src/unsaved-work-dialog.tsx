'use client';

import type { ReactElement } from 'react';
import { Button } from './button.js';
import { Dialog } from './dialog.js';

export type UnsavedWorkReason = 'switch' | 'close' | 'navigate';

export interface UnsavedWorkDialogProps {
  open: boolean;
  /** When true, the action row includes Save. */
  canSave?: boolean;
  /** True while the save handler is running. */
  pending?: boolean;
  onStay: () => void;
  onDiscard: () => void;
  onSave?: () => void;
}

const SAVE_DESCRIPTION =
  'You have unsaved changes. Do you want to save them before leaving?';
const DISCARD_DESCRIPTION =
  'You have unsaved changes. Do you want to discard them before leaving?';

/**
 * Asks before leaving unsaved work. Built on the centered Dialog.
 * Escape and the backdrop stay. Initial focus is Stay so Enter does not
 * discard or save. There is no separate Close or Cancel button.
 */
export function UnsavedWorkDialog({
  open,
  canSave = false,
  pending = false,
  onStay,
  onDiscard,
  onSave,
}: UnsavedWorkDialogProps): ReactElement | null {
  const showSave = canSave && onSave !== undefined;
  return (
    <Dialog
      open={open}
      title="Save changes?"
      description={showSave ? SAVE_DESCRIPTION : DISCARD_DESCRIPTION}
      onClose={() => {
        if (!pending) {
          onStay();
        }
      }}
      actionRow={
        <>
          <Button
            type="button"
            variant="secondary"
            disabled={pending}
            onClick={onDiscard}
          >
            Discard
          </Button>
          <Button
            type="button"
            variant="secondary"
            data-autofocus=""
            disabled={pending}
            onClick={onStay}
          >
            Stay
          </Button>
          {showSave ? (
            <Button type="button" pending={pending} onClick={onSave}>
              Save
            </Button>
          ) : null}
        </>
      }
    />
  );
}
