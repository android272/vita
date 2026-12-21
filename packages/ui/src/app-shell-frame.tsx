import { useState, type ReactElement, type ReactNode } from 'react';
import { classes } from './classes.js';
import { EmptyState } from './empty-state.js';
import { ErrorState } from './error-state.js';
import { LoadingState } from './loading-state.js';
import {
  isNavLinkCurrent,
  type NavLink,
  type NavLinkComponent,
  type NavLinkRenderProps,
} from './module-nav.js';
import {
  globalDestinations,
  type ShellDestination,
} from './shell-destinations.js';
import { VitaIcon } from './vita-icon.js';

export type ShellStatus =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'refresh-error'; message: string }
  | { kind: 'empty' }
  | { kind: 'ready' };

export interface AppShellFrameProps {
  currentPath: string;
  /** When omitted, Home, Apps, Switcher, and Search are shown. Settings is optional. */
  showSettings?: boolean;
  /** Route for Settings. Defaults to `/settings`. */
  settingsHref?: string;
  destinations?: readonly ShellDestination[];
  pinned?: readonly NavLink[];
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  onActivate?: (destination: ShellDestination) => void;
  drawerOpen?: boolean;
  switcherOpen?: boolean;
  searchOpen?: boolean;
  status: ShellStatus;
  busy?: boolean;
  onRetry: () => void;
  linkComponent?: NavLinkComponent;
  headerAside?: ReactNode;
  overlays?: ReactNode;
  children: ReactNode;
}

/**
 * Household shell. Desktop navigation collapses. The phone bar lists at most
 * five global destinations and does not list every module.
 * Pinned apps stay in the desktop sidebar.
 */
export function AppShellFrame({
  currentPath,
  showSettings = false,
  settingsHref = '/settings',
  destinations,
  pinned = [],
  collapsed = false,
  onToggleCollapsed,
  onActivate,
  drawerOpen = false,
  switcherOpen = false,
  searchOpen = false,
  status,
  busy = false,
  onRetry,
  linkComponent,
  headerAside = null,
  overlays = null,
  children,
}: AppShellFrameProps): ReactElement {
  const [uncontrolledCollapsed, setUncontrolledCollapsed] = useState(false);
  const isCollapsed =
    onToggleCollapsed === undefined ? uncontrolledCollapsed : collapsed;
  const toggleCollapsed =
    onToggleCollapsed ??
    (() => {
      setUncontrolledCollapsed((current) => !current);
    });
  const items =
    destinations ?? globalDestinations({ showSettings, settingsHref });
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
        <GlobalNav
          items={items}
          pinned={pinned}
          currentPath={currentPath}
          collapsed={isCollapsed}
          busy={busy}
          drawerOpen={drawerOpen}
          switcherOpen={switcherOpen}
          searchOpen={searchOpen}
          onActivate={onActivate}
          onToggleCollapsed={toggleCollapsed}
          linkComponent={linkComponent}
          className={classes(
            'hidden shrink-0 flex-col border-r border-line bg-surface md:sticky md:top-0 md:flex md:max-h-dvh md:overflow-y-auto',
            isCollapsed ? 'w-16' : 'w-60',
          )}
          dataNav="sidebar"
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
                message="Turn a module on for this household and it will appear in the app drawer."
              />
            </div>
          ) : null}
          {showChildren ? children : null}
        </main>
      </div>
      <GlobalNav
        items={items}
        pinned={[]}
        currentPath={currentPath}
        collapsed={false}
        busy={busy}
        drawerOpen={drawerOpen}
        switcherOpen={switcherOpen}
        searchOpen={searchOpen}
        onActivate={onActivate}
        linkComponent={linkComponent}
        className="fixed inset-x-0 bottom-0 z-20 max-w-full border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
        dataNav="tabs"
        phone
      />
      {overlays}
    </div>
  );
}

function GlobalNav({
  items,
  pinned,
  currentPath,
  collapsed,
  busy,
  drawerOpen,
  switcherOpen,
  searchOpen,
  onActivate,
  onToggleCollapsed,
  linkComponent,
  className,
  dataNav,
  phone = false,
}: {
  items: readonly ShellDestination[];
  pinned: readonly NavLink[];
  currentPath: string;
  collapsed: boolean;
  busy: boolean;
  drawerOpen: boolean;
  switcherOpen: boolean;
  searchOpen: boolean;
  onActivate?: (destination: ShellDestination) => void;
  onToggleCollapsed?: () => void;
  linkComponent?: NavLinkComponent;
  className: string;
  dataNav: 'sidebar' | 'tabs';
  phone?: boolean;
}): ReactElement {
  const LinkComponent = linkComponent ?? DefaultBrandLink;
  const phoneItems = phone ? items.slice(0, 5) : items;
  return (
    <nav
      aria-label="Global"
      aria-busy={busy}
      data-nav={dataNav}
      data-destination-count={phone ? phoneItems.length : undefined}
      className={className}
    >
      <ul
        className={
          phone
            ? 'flex gap-1 overflow-x-hidden px-2 py-2'
            : 'flex flex-col gap-1 p-3'
        }
      >
        {phone ? null : (
          <li>
            <button
              type="button"
              className="inline-flex min-h-12 min-w-12 items-center gap-2 rounded-lg px-3"
              aria-expanded={!collapsed}
              onClick={onToggleCollapsed}
            >
              <VitaIcon name={collapsed ? 'chevron-right' : 'chevron-left'} />
              <span className={collapsed ? 'sr-only' : undefined}>
                {collapsed ? 'Expand navigation' : 'Collapse navigation'}
              </span>
            </button>
          </li>
        )}
        {phoneItems.map((item) => (
          <li key={item.id} className={phone ? 'flex flex-1' : 'flex'}>
            <DestinationControl
              item={item}
              currentPath={currentPath}
              collapsed={phone || collapsed}
              expanded={
                item.id === 'apps'
                  ? drawerOpen
                  : item.id === 'switcher'
                    ? switcherOpen
                    : item.id === 'search'
                      ? searchOpen
                      : undefined
              }
              LinkComponent={LinkComponent}
              onActivate={onActivate}
              phone={phone}
            />
          </li>
        ))}
        {phone
          ? null
          : pinned.map((link) => {
              const current = isNavLinkCurrent(link.href, currentPath);
              return (
                <li key={link.href} className="flex">
                  <LinkComponent
                    href={link.href}
                    aria-current={current ? 'page' : undefined}
                    className={classes(
                      'flex min-h-12 min-w-12 w-full items-center rounded-lg px-3',
                      current
                        ? 'bg-foreground/10 font-semibold'
                        : 'font-medium',
                    )}
                  >
                    <span className={collapsed ? 'sr-only' : undefined}>
                      {link.label}
                    </span>
                  </LinkComponent>
                </li>
              );
            })}
      </ul>
    </nav>
  );
}

function DestinationControl({
  item,
  currentPath,
  collapsed,
  expanded,
  LinkComponent,
  onActivate,
  phone,
}: {
  item: ShellDestination;
  currentPath: string;
  collapsed: boolean;
  expanded?: boolean;
  LinkComponent: NavLinkComponent;
  onActivate?: (destination: ShellDestination) => void;
  phone: boolean;
}): ReactElement {
  const current =
    item.href !== null && isNavLinkCurrent(item.href, currentPath);
  const className = classes(
    'inline-flex min-h-12 min-w-12 items-center gap-2 rounded-lg px-3',
    phone ? 'w-full justify-center' : 'w-full',
    current ? 'bg-foreground/10 font-semibold' : 'font-medium',
  );
  const label = (
    <>
      <VitaIcon name={item.icon} />
      <span className={collapsed ? 'sr-only' : undefined}>{item.label}</span>
    </>
  );
  if (item.href === null) {
    return (
      <button
        type="button"
        className={className}
        aria-expanded={expanded}
        aria-haspopup="dialog"
        onClick={() => {
          onActivate?.(item);
        }}
      >
        {label}
      </button>
    );
  }
  return (
    <LinkComponent
      href={item.href}
      aria-current={current ? 'page' : undefined}
      className={className}
    >
      {label}
    </LinkComponent>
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
  onClick,
}: NavLinkRenderProps): ReactElement {
  return (
    <a href={href} className={className} onClick={onClick}>
      {children}
    </a>
  );
}
