import type { KeyboardEvent, MouseEvent, ReactElement, ReactNode } from 'react';
import { classes } from './classes.js';

export interface NavModule {
  id: string;
  name: string;
  enabled: boolean;
}

export interface NavLink {
  href: string;
  label: string;
}

export interface NavLinkRenderProps {
  href: string;
  className?: string;
  'aria-current'?: 'page';
  children: ReactNode;
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
}

export type NavLinkComponent = (props: NavLinkRenderProps) => ReactElement;

export const HOME_NAV_LINK: NavLink = { href: '/', label: 'Home' };

/** Enabled modules only, in the order the API returned them. */
export function linksForEnabledModules(
  modules: readonly NavModule[],
): NavLink[] {
  const links: NavLink[] = [];
  for (const module of modules) {
    if (module.enabled !== true) {
      continue;
    }
    links.push({ href: `/${module.id}`, label: module.name });
  }
  return links;
}

export function shellNavLinks(modules: readonly NavModule[]): NavLink[] {
  return [HOME_NAV_LINK, ...linksForEnabledModules(modules)];
}

export function normalizeNavPath(path: string): string {
  const withoutQuery = path.split('?')[0] ?? '/';
  const withoutHash = withoutQuery.split('#')[0] ?? '/';
  if (withoutHash.length > 1 && withoutHash.endsWith('/')) {
    return withoutHash.slice(0, -1);
  }
  return withoutHash === '' ? '/' : withoutHash;
}

export function isNavLinkCurrent(href: string, currentPath: string): boolean {
  const path = normalizeNavPath(currentPath);
  if (href === '/') {
    return path === '/';
  }
  return path === href || path.startsWith(`${href}/`);
}

export interface ModuleNavProps {
  links: readonly NavLink[];
  currentPath: string;
  label: string;
  orientation: 'vertical' | 'horizontal';
  className?: string;
  linkComponent?: NavLinkComponent;
  busy?: boolean;
  navId?: string;
}

export function ModuleNav({
  links,
  currentPath,
  label,
  orientation,
  className,
  linkComponent,
  busy = false,
  navId,
}: ModuleNavProps): ReactElement {
  const LinkComponent = linkComponent ?? DefaultNavLink;

  function onKeyDown(event: KeyboardEvent<HTMLUListElement>): void {
    moveNavFocus(event);
  }

  return (
    <nav
      id={navId}
      aria-label={label}
      aria-busy={busy}
      data-nav={orientation === 'vertical' ? 'sidebar' : 'tabs'}
      className={className}
    >
      <ul
        className={
          orientation === 'vertical'
            ? 'flex flex-col gap-1 p-3'
            : 'flex gap-1 overflow-x-auto px-2 py-2'
        }
        onKeyDown={onKeyDown}
      >
        {links.map((link) => {
          const current = isNavLinkCurrent(link.href, currentPath);
          return (
            <li key={link.href} className="flex">
              <LinkComponent
                href={link.href}
                aria-current={current ? 'page' : undefined}
                className={classes(
                  'flex min-h-12 min-w-12 items-center rounded-lg px-3 text-foreground',
                  orientation === 'horizontal'
                    ? 'shrink-0 whitespace-nowrap'
                    : 'w-full break-words',
                  current ? 'bg-foreground/10 font-semibold' : 'font-medium',
                )}
              >
                {link.label}
              </LinkComponent>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function DefaultNavLink({
  href,
  className,
  children,
  onClick,
  ...rest
}: NavLinkRenderProps): ReactElement {
  return (
    <a href={href} className={className} onClick={onClick} {...rest}>
      {children}
    </a>
  );
}

function moveNavFocus(event: KeyboardEvent<HTMLUListElement>): void {
  const key = event.key;
  if (
    key !== 'ArrowDown' &&
    key !== 'ArrowUp' &&
    key !== 'ArrowLeft' &&
    key !== 'ArrowRight' &&
    key !== 'Home' &&
    key !== 'End'
  ) {
    return;
  }

  const links = [...event.currentTarget.querySelectorAll('a')];
  const index = links.findIndex((link) => link === document.activeElement);
  if (index < 0 || links.length === 0) {
    return;
  }

  event.preventDefault();
  const nextIndex = nextLinkIndex(index, links.length, key);
  const next = links[nextIndex];
  if (next === undefined) {
    return;
  }
  next.focus();
}

function nextLinkIndex(index: number, length: number, key: string): number {
  if (key === 'Home') {
    return 0;
  }
  if (key === 'End') {
    return length - 1;
  }
  if (key === 'ArrowDown' || key === 'ArrowRight') {
    return (index + 1) % length;
  }
  return (index - 1 + length) % length;
}
