import Link from 'next/link';
import type { ReactElement, ReactNode } from 'react';

export function GuestFrame({
  children,
}: {
  children: ReactNode;
}): ReactElement {
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="border-b border-line bg-surface px-4 py-2">
        <Link
          href="/"
          className="inline-flex min-h-12 items-center text-lg font-semibold tracking-tight"
        >
          Vita
        </Link>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-xl px-4 py-8"
      >
        {children}
      </main>
    </div>
  );
}
