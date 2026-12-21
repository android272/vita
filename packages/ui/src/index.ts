export { AppDrawer, groupByCategory, moduleMatches } from './app-drawer.js';
export type { AppDrawerProps } from './app-drawer.js';
export { AppShellFrame } from './app-shell-frame.js';
export type { AppShellFrameProps, ShellStatus } from './app-shell-frame.js';
export { AppSwitcher } from './app-switcher.js';
export type { AppSwitcherProps, OpenWorkspace } from './app-switcher.js';
export { CommandPalette } from './command-palette.js';
export type { CommandPaletteProps } from './command-palette.js';
export { useCommandShortcut } from './command-shortcut.js';
export { Dashboard } from './dashboard.js';
export type { DashboardProps } from './dashboard.js';
export {
  clearDraft,
  clearSessionDraft,
  draftStorageKey,
  readDraft,
  readSessionDraft,
  writeDraft,
  writeSessionDraft,
} from './draft-storage.js';
export type { DraftStore } from './draft-storage.js';
export { EmptyState } from './empty-state.js';
export type { EmptyStateProps } from './empty-state.js';
export { ErrorState } from './error-state.js';
export type { ErrorStateProps } from './error-state.js';
export { LoadingState } from './loading-state.js';
export type { LoadingStateProps } from './loading-state.js';
export {
  moduleShownInShell,
  shellVisibility,
  visibleModules,
} from './module-visibility.js';
export type {
  ShellModule,
  ShellRoute,
  ShellVisibility,
  ShellVisibilityKind,
} from './module-visibility.js';
export { Overlay } from './overlay.js';
export type { OverlayProps } from './overlay.js';
export {
  buildPaletteEntries,
  paletteGroupLabel,
  PALETTE_GROUPS,
} from './palette-results.js';
export type {
  PaletteCommand,
  PaletteEntry,
  PaletteGroupId,
  PaletteRecord,
  PaletteSetting,
  PaletteWidget,
} from './palette-results.js';
export {
  globalDestinations,
  PHONE_DESTINATION_LIMIT,
} from './shell-destinations.js';
export type {
  ShellDestination,
  ShellDestinationId,
} from './shell-destinations.js';
export { UnsavedWorkDialog } from './unsaved-work-dialog.js';
export type {
  UnsavedWorkDialogProps,
  UnsavedWorkReason,
} from './unsaved-work-dialog.js';
export { VitaIcon } from './vita-icon.js';
export type { VitaIconProps } from './vita-icon.js';
export { WidgetFrame } from './widget-frame.js';
export type {
  WidgetFrameProps,
  WidgetFrameRow,
  WidgetFrameState,
} from './widget-frame.js';
export {
  HOME_NAV_LINK,
  ModuleNav,
  isNavLinkCurrent,
  linksForEnabledModules,
  normalizeNavPath,
  shellNavLinks,
} from './module-nav.js';
export type {
  ModuleNavProps,
  NavLink,
  NavLinkComponent,
  NavLinkRenderProps,
  NavModule,
} from './module-nav.js';
export { Placeholder } from './placeholder.js';
export type { PlaceholderProps } from './placeholder.js';
