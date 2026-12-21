import type { ReactElement } from 'react';
import { EmptyState } from './empty-state.js';
import { Overlay } from './overlay.js';
import type { NavLinkComponent, NavLinkRenderProps } from './module-nav.js';

export interface OpenWorkspace {
  moduleId: string;
  name: string;
  destination: string | null;
}

export interface AppSwitcherProps {
  open: boolean;
  workspaces: readonly OpenWorkspace[];
  onOpen: (moduleId: string) => void;
  onCloseWorkspace: (moduleId: string) => void;
  onClose: () => void;
  linkComponent?: NavLinkComponent;
}

/**
 * Returns to a workspace that is already open.
 * It is not a second copy of the app drawer.
 */
export function AppSwitcher({
  open,
  workspaces,
  onOpen,
  onCloseWorkspace,
  onClose,
  linkComponent,
}: AppSwitcherProps): ReactElement | null {
  const LinkComponent = linkComponent ?? DefaultLink;
  return (
    <Overlay open={open} title="Open workspaces" onClose={onClose}>
      {workspaces.length === 0 ? (
        <EmptyState
          title="No workspaces are open"
          message="Open an app from the drawer. Coming back here restores that workspace."
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {workspaces.map((workspace) => (
            <li key={workspace.moduleId} className="flex gap-1">
              <LinkComponent
                href={`/${workspace.moduleId}`}
                className="flex min-h-12 min-w-12 flex-1 flex-col justify-center rounded-lg px-3 text-left"
                onClick={(event) => {
                  event.preventDefault();
                  onOpen(workspace.moduleId);
                }}
              >
                <span className="font-medium">{workspace.name}</span>
                <span className="text-sm text-muted">
                  {workspace.destination ?? 'Opens the saved workspace'}
                </span>
              </LinkComponent>
              <button
                type="button"
                className="inline-flex min-h-12 items-center rounded-lg px-3"
                onClick={() => {
                  onCloseWorkspace(workspace.moduleId);
                }}
              >
                Close {workspace.name} workspace
              </button>
            </li>
          ))}
        </ul>
      )}
    </Overlay>
  );
}

function DefaultLink({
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
