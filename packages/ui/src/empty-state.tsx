import type { ReactElement } from 'react';

export interface EmptyStateProps {
  title: string;
  message: string;
}

export function EmptyState({ title, message }: EmptyStateProps): ReactElement {
  return (
    <div role="status" className="max-w-xl">
      <p className="text-base font-semibold text-foreground">{title}</p>
      <p className="mt-1 break-words text-base leading-6 text-muted">
        {message}
      </p>
    </div>
  );
}
