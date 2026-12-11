import type { ReactElement } from 'react';

export interface LoadingStateProps {
  label?: string;
}

export function LoadingState({
  label = 'Loading',
}: LoadingStateProps): ReactElement {
  return (
    <div role="status" className="flex min-h-12 items-center">
      <p className="text-base text-muted">{label}</p>
    </div>
  );
}
