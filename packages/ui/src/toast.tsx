import type { ReactElement, ReactNode } from 'react';
import { CircleAlert, CircleCheck, TriangleAlert, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { classes } from './classes.js';
import { Icon } from './icon.js';
import { IconButton } from './icon-button.js';

export type ToastTone = 'danger' | 'warning' | 'success';

export interface ToastProps {
  title: string;
  message: string;
  tone: ToastTone;
  onDismiss: () => void;
}

const TONE_ICON: Record<ToastTone, LucideIcon> = {
  danger: CircleAlert,
  warning: TriangleAlert,
  success: CircleCheck,
};

const TONE_CLASS: Record<ToastTone, string> = {
  danger: 'border-danger',
  warning: 'border-warning',
  success: 'border-success',
};

const TONE_ICON_CLASS: Record<ToastTone, string> = {
  danger: 'text-danger',
  warning: 'text-warning',
  success: 'text-success',
};

/**
 * One short message. It stays until `onDismiss`. It does not disappear on
 * a timer. Danger uses `role="alert"`. Warning and success use `role="status"`.
 * The icon and the title both carry the tone. The dismiss control's name is
 * "Dismiss" plus the title. Do not put a secret or a stack trace in `message`.
 */
export function Toast({
  title,
  message,
  tone,
  onDismiss,
}: ToastProps): ReactElement {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={classes(
        'flex items-start gap-3 rounded-lg border bg-surface p-3',
        TONE_CLASS[tone],
      )}
    >
      <Icon icon={TONE_ICON[tone]} className={TONE_ICON_CLASS[tone]} />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-foreground">{title}</p>
        <p className="mt-1 break-words text-muted">{message}</p>
      </div>
      <IconButton label={`Dismiss ${title}`} icon={X} onClick={onDismiss} />
    </div>
  );
}

export interface ToastRegionProps {
  label?: string;
  children?: ReactNode;
}

/**
 * Stack of toasts. With no children, it says there are no notifications.
 * It does not fetch and does not write `localStorage`.
 */
export function ToastRegion({
  label = 'Notifications',
  children,
}: ToastRegionProps): ReactElement {
  return (
    <div aria-label={label} className="flex w-full max-w-sm flex-col gap-2">
      {children === undefined || children === null ? (
        <p role="status" className="text-sm text-muted">
          No notifications.
        </p>
      ) : (
        children
      )}
    </div>
  );
}
