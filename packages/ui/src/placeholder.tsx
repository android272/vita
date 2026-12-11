import type { ReactElement } from 'react';

export interface PlaceholderProps {
  title: string;
  message: string;
}

export function Placeholder({
  title,
  message,
}: PlaceholderProps): ReactElement {
  return (
    <section>
      <h1 className="text-4xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-4 text-lg leading-7">{message}</p>
    </section>
  );
}
