import type { ReactElement, ReactNode } from 'react';
import { EmptyState } from './empty-state.js';
import { ErrorState } from './error-state.js';
import { LoadingState } from './loading-state.js';
import {
  ModuleNav,
  type NavLink,
  type NavLinkComponent,
  type NavLinkRenderProps,
} from './module-nav.js';

export type ShellStatus =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'refresh-error'; message: string }
  | { kind: 'empty' }
  | { kind: 'ready' };

export interface AppShellFrameProps {
  currentPath: string;
  links: readonly NavLink[];
  status: ShellStatus;
  busy?: boolean;
  onRetry: () => void;
  linkComponent?: NavLinkComponent;
  /** Signed-in account controls, such as the logout button. */
  headerAside?: ReactNode;
  children: ReactNode;
}

const NAV_LABEL = 'Primary';

/**
 * Household shell: sidebar from the `md` breakpoint up, a scrolling tab bar
 * below that so the layout stays usable at 360px. One of the two navs is
 * `display: none`, so keyboard users only reach the visible one.
 */
export function AppShellFrame({
  currentPath,
  links,
  status,
  busy = false,
  onRetry,
  linkComponent,
  headerAside = null,
  children,
}: AppShellFrameProps): ReactElement {
  const showChildren = status.kind !== 'loading' && status.kind !== 'error';
  const errorMessage =
    status.kind === 'error' || status.kind === 'refresh-error'
      ? status.message
      : null;

  return (
    <div className="flex min-h-dvh w-full min-w-0 max-w-full flex-col overflow-x-hidden bg-background text-foreground">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line bg-surface px-4 py-2 md:px-6">
        <BrandLink linkComponent={linkComponent} />
        {headerAside}
      </header>
      <div className="flex min-h-0 min-w-0 flex-1">
        <ModuleNav
          links={links}
          currentPath={currentPath}
          label={NAV_LABEL}
          orientation="vertical"
          busy={busy}
          linkComponent={linkComponent}
          className="hidden w-60 shrink-0 border-r border-line bg-surface md:sticky md:top-0 md:block md:max-h-dvh md:overflow-y-auto"
        />
        <main
          id="main"
          tabIndex={-1}
          className="min-w-0 flex-1 px-4 py-6 pb-28 md:px-8 md:py-8 md:pb-10"
        >
          {status.kind === 'loading' ? (
            <LoadingState label="Loading modules" />
          ) : null}
          {errorMessage !== null ? (
            <div className={showChildren ? 'mb-6' : undefined}>
              <ErrorState
                title="Could not load modules"
                message={errorMessage}
                onRetry={onRetry}
              />
            </div>
          ) : null}
          {status.kind === 'empty' ? (
            <div className="mb-6">
              <EmptyState
                title="No modules are enabled"
                message="Turn a module on for this household and it will appear in the navigation."
              />
            </div>
          ) : null}
          {showChildren ? children : null}
        </main>
      </div>
      <ModuleNav
        links={links}
        currentPath={currentPath}
        label={NAV_LABEL}
        orientation="horizontal"
        busy={busy}
        linkComponent={linkComponent}
        className="fixed inset-x-0 bottom-0 z-20 max-w-full border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
      />
    </div>
  );
}

function BrandLink({
  linkComponent,
}: {
  linkComponent?: NavLinkComponent;
}): ReactElement {
  const LinkComponent = linkComponent ?? DefaultBrandLink;
  return (
    <LinkComponent
      href="/"
      className="inline-flex min-h-12 items-center text-lg font-semibold tracking-tight text-foreground"
    >
      Vita
    </LinkComponent>
  );
}

function DefaultBrandLink({
  href,
  className,
  children,
}: NavLinkRenderProps): ReactElement {
  return (
    <a href={href} className={className}>
      {children}
    </a>
  );
}
