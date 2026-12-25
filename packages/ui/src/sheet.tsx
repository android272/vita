'use client';

import { useId, useRef, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './button.js';
import { FieldError } from './field.js';
import { sheetBackdropClassName, sheetPanelClassName } from './styles.js';
import { useModal, useMounted } from './use-modal.js';

export interface SheetProps {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children?: ReactNode;
  /** Recoverable problem inside the sheet. Shown as an alert. */
  error?: string;
}

/**
 * Secondary context in a modal panel. On a narrow screen the panel fills
 * the viewport. Do not use a sheet for a short yes/no; use `Dialog`.
 * Keyboard matches `Dialog`: focus moves in, Tab stays inside, Escape calls
 * `onClose`, and focus returns to the opener. The accessible name is the title.
 * The sheet does not write `localStorage`.
 */
export function Sheet({
  open,
  title,
  description,
  onClose,
  children,
  error,
}: SheetProps): ReactElement | null {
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
      className={sheetBackdropClassName}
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
        className={sheetPanelClassName}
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
        <div className="mt-4 min-h-0 flex-1 overflow-y-auto pb-2">
          {children === undefined ? (
            <p role="status" className="text-muted">
              Nothing to show.
            </p>
          ) : (
            children
          )}
        </div>
        <div className="mt-4 flex shrink-0 justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
