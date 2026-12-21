# Vita Shared UI Components

> **Status:** Accepted component specification, reconciled on 2026-12-21 with `@vita/ui`.
> **Look:** [UI.md](UI.md). **Behavior:** [UX.md](UX.md). **Registration:** [MODULES.md](MODULES.md).

## 1. Package

Shared interface components live in `packages/ui` (`@vita/ui`). The web app already depends on it. Modules import from `@vita/ui` instead of copying markup.

Exported today:

| Export                                                 | Role                                         |
| ------------------------------------------------------ | -------------------------------------------- |
| `AppShellFrame`                                        | Global frame, collapsible sidebar, phone bar |
| `AppDrawer`, `AppSwitcher`, `CommandPalette`           | Drawer, open workspaces, search              |
| `Dashboard`, `WidgetFrame`                             | Home widgets and their states                |
| `Overlay`, `UnsavedWorkDialog`                         | Modal sheet and unsaved-work prompt          |
| `ModuleNav`, `shellNavLinks`, `linksForEnabledModules` | Older link helpers. Not the phone tab bar.   |
| `EmptyState`                                           | First-use and no-results                     |
| `ErrorState`                                           | Recoverable error                            |
| `LoadingState`                                         | Loading                                      |
| `Placeholder`                                          | Unbuilt module destination                   |

`classes` in `packages/ui/src/classes.ts` joins class names. Prefer it to string concatenation.

New shared components go in this package with a test next to them (`*.test.tsx`, Vitest, Testing Library). Domain components (a recipe ingredient editor, a pantry row) stay in the module and compose these primitives.

Icons inside shared components use Lucide React, as [UI.md](UI.md) specifies. Colors use the stone/sand tokens. No module forks the button, dialog, or nav styles.

## 2. Layers

**Shell (Core).** `AppShellFrame`, global navigation, app drawer, app switcher, command palette, settings entry, profile. The shell does not own recipe or pantry state.

**Shared controls (design system).** Buttons, icon buttons, links, inputs, selects, checkboxes, switches, field errors, tabs, menus, dialogs, sheets, toasts, loading, empty, error, restricted, pagination, filters.

**Layout.** Page header, section header, cards, lists, tables, responsive grids.

**Dashboard.** Canvas, widget frame, widget empty/error/restricted states.

**Domain.** Module-owned, built from the layers above.

Controls that are not in `@vita/ui` yet are still specified here so a module does not invent a one-off. Add the primitive to the package when the first screen needs it.

## 3. Contract for a shared component

Document, in the component file or its test name:

- Purpose and when not to use it.
- Props, including controlled value and change handler where it edits state.
- Keyboard behavior and focus.
- Loading, empty, error, and disabled rendering.
- Accessible name.

Avoid two props that do the same thing.

## 4. Navigation components

### App shell

`AppShellFrame` is the persistent frame. Module pages render in it. It does not fetch domain records.

### Global navigation

`AppShellFrame` shows Home, Apps, Switcher, Search, and Settings when the caller may open Settings. The phone bar is that list and stops at five items. Pinned modules render in the desktop sidebar only. `linksForEnabledModules` is not the phone tab bar.

`AppDrawer` lists modules `moduleShownInShell` allows, grouped by category, with a separate Recent list and a separate Pinned list. Disabled, Hidden, and Locked use different copy in `shellVisibility`. Hidden is not a dimmed disabled row. Phase 1 does not build the PIN prompt or the private area.

`AppSwitcher` lists open workspaces and restores them. It is not a second drawer.

Do not add a second nav implementation in `apps/web` that re-filters modules with different rules. Extend `@vita/ui`.

### Breadcrumbs

Use them when they help. Browser back, in-module back, return to list, and app switch are different controls.

## 5. Command palette

The palette component:

- Focuses its input when opened.
- Groups apps, destinations, records, commands, and settings.
- Moves with the keyboard.
- Shows why a command needs more context.
- Confirms destructive commands.
- Renders empty, loading, and no-results states.

Core matches, authorizes, and dispatches. The component MUST NOT call a module handler directly.

## 6. Forms

Shared fields include label, optional help, required marker, error text, and pending/saved status. Modules compute domain validation. The field renders it.

Client checks are not the security check. The API still validates.

Dirty forms participate in the unsaved-work prompt from [UX.md](UX.md). Draft persistence is `sessionStorage` for non-sensitive values only. Shared form components MUST NOT write `localStorage`.

## 7. Dialogs and sheets

Dialogs are for short decisions. Sheets are for secondary context. Full pages are for long editing.

Overlays move focus in, restore it on close, close on Escape when that cannot discard work silently, and block the page behind them when they are modal. On a phone they fit the viewport. Destructive buttons say what will be deleted.

## 8. Widgets

The dashboard canvas owns position and size. The widget frame owns title, actions, and the loading, empty, error, and restricted states. The module fills the ready state.

Data arrives from the widget provider. The frame does not query the API on its own and does not assume a configured widget is allowed. Restricted means the viewer cannot see the rows. It does not name those rows.

## 9. Feedback

Use `EmptyState`, `ErrorState`, and `LoadingState` before adding another pattern. Add a restricted state beside them when a screen can be forbidden without being empty.

Messages say what happened and what to do next. They do not include stack traces, connection strings, or the body of a record the caller cannot see.

## 10. Tables and lists

Sorting, filtering, and paging use shared controls. On a narrow viewport, prefer a stacked list with visible labels over a squeezed table. Selection state is text plus a selected style, not color alone.

## 11. Accessibility baseline

Shared components use semantic elements, keyboard operation, visible focus from the global `:focus-visible` rule, accessible names, and focus return for overlays. Asynchronous errors use a method screen readers can observe (`ErrorState` text is in the page, not only a color). Primary targets stay at least 44 by 44 CSS pixels. Reduced motion is respected.

A component is unfinished until its test covers the keyboard path and the empty or error state it claims to support.

## 12. Theme and icons

Components read `bg-background`, `text-foreground`, `text-muted`, `bg-surface`, and `border-line`. They look correct in light, dark, and system because those utilities follow the variables in [UI.md](UI.md). They do not read `prefers-color-scheme` themselves.

Icons are Lucide components with `aria-hidden` when the control already has text, or an accessible name when the icon is the control.

## 13. Changes

`@vita/ui` is Core. A breaking prop change updates this document and the `vita-ui-development` skill, and migrates callers in the same PR. Modules do not copy a component locally to avoid a shared fix.

## 14. Related documents

- [UX.md](UX.md) — drawer, switcher, workspace, disabled, locked, hidden.
- [UI.md](UI.md) — tokens, theme setting, Lucide.
- [MODULES.md](MODULES.md) — how a module registers routes and widgets.
- [ARCHITECTURE.md](ARCHITECTURE.md) — the services behind the shell.
