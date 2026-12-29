'use client';

import { useId, useRef, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './button.js';
import { FieldError } from './field.js';
import {
  dialogActionsClassName,
  dialogBackdropClassName,
  dialogPanelClassName,
} from './styles.js';
import { useModal, useMounted } from './use-modal.js';

export interface DialogProps {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children?: ReactNode;
  /** Recoverable problem inside the dialog. Shown as an alert. */
  error?: string;
  /**
   * Buttons placed after Cancel in the action row. Use this for the primary
   * or destructive action, including a submit button for a form in the dialog.
   */
  actions?: ReactNode;
  /**
   * Replaces the default Cancel-plus-actions row. Use when the dialog needs
   * a different set of buttons.
   */
  actionRow?: ReactNode;
}

/**
 * Short decision in a modal. Do not put a long editor here; use a page.
 * Keyboard: focus moves into the dialog, Tab stays inside, and Escape calls
 * `onClose`. Focus returns to the control that opened it. Cancel and the
 * backdrop also call `onClose`. Neither confirms the action.
 * The accessible name is the title. The overlay does not clear form state
 * and does not write `localStorage`.
 */
export function Dialog({
  open,
  title,
  description,
  onClose,
  children,
  error,
  actions,
  actionRow,
}: DialogProps): ReactElement | null {
  const titleId = useId();
  const descriptionId = useId();
  const errorId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const mounted = useMounted();
  const live = open && mounted;
  useModal(live, panelRef, onClose);

  if (!live) {
    return null;
  }

  const describedBy = [
    description === undefined ? undefined : descriptionId,
    error === undefined ? undefined : errorId,
  ]
    .filter((value): value is string => value !== undefined)
    .join(' ');

  return createPortal(
    <div
      className={dialogBackdropClassName}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describedBy === '' ? undefined : describedBy}
        tabIndex={-1}
        className={dialogPanelClassName}
      >
        <h2 id={titleId} className="text-xl font-semibold">
          {title}
        </h2>
        {description === undefined ? null : (
          <p id={descriptionId} className="mt-2 leading-6 text-muted">
            {description}
          </p>
        )}
        {error === undefined ? null : (
          <FieldError id={errorId}>{error}</FieldError>
        )}
        {children === undefined ? (
          description === undefined && error === undefined ? (
            <p role="status" className="mt-4 text-muted">
              Nothing to show.
            </p>
          ) : null
        ) : (
          <div className="mt-4">{children}</div>
        )}
        <div className={dialogActionsClassName}>
          {actionRow === undefined ? (
            <>
              <Button type="button" variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              {actions}
            </>
          ) : (
            actionRow
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
