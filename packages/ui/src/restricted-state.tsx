import type { ReactElement } from 'react';
import { Lock } from 'lucide-react';
import { Icon } from './icon.js';

export interface RestrictedStateProps {
  title: string;
  message: string;
}

/**
 * The viewer is not allowed to see the rows. Say that, and what to do next.
 * Do not pass the hidden record's name, notes, or other contents.
 * This is not an empty list and it is not a disabled module.
 * It is not a keyboard control. The sentence is in reading order.
 * The lock icon is decorative. The accessible name is the title and message.
 */
export function RestrictedState({
  title,
  message,
}: RestrictedStateProps): ReactElement {
  return (
    <div
      role="status"
      className="max-w-xl rounded-lg border border-line bg-surface px-4 py-3"
    >
      <p className="flex items-center gap-2 text-base font-semibold text-foreground">
        <Icon icon={Lock} size={20} />
        {title}
      </p>
      <p className="mt-1 break-words text-base leading-6 text-muted">
        {message}
      </p>
    </div>
  );
}
