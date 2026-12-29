# Vita Shared UI Components

> **Status:** Accepted component specification, reconciled on 2026-12-21 with `@vita/ui`.
> **Look:** [UI.md](UI.md). **Behavior:** [UX.md](UX.md). **Registration:** [MODULES.md](MODULES.md).

## 1. Package

Shared interface components live in `packages/ui` (`@vita/ui`). The web app already depends on it. Modules import from `@vita/ui` instead of copying markup.

Exported from `@vita/ui`:

| Export                                                 | Role                                         |
| ------------------------------------------------------ | -------------------------------------------- |
| `AppShellFrame`                                        | Global frame, collapsible sidebar, phone bar |
| `AppDrawer`, `AppSwitcher`, `CommandPalette`           | Drawer, open workspaces, search              |
| `Dashboard`, `WidgetFrame`                             | Home widgets and their states                |
| `Overlay`                                              | Modal sheet                                  |
| `UnsavedWorkDialog`                                    | Centered unsaved-work prompt                 |
| `ModuleNav`, `shellNavLinks`, `linksForEnabledModules` | Older link helpers. Not the phone tab bar.   |
| `EmptyState`                                           | First-use and no-results                     |
| `ErrorState`                                           | Recoverable error                            |
| `LoadingState`                                         | Loading                                      |
| `ProgressBar`                                          | Determinate 0–100 progress                   |
| `Placeholder`                                          | Unbuilt module destination                   |
| `Button`, `IconButton`                                 | Actions. Icon buttons require `label`        |
| `Form`, `FormMarkerProvider`, `FormRequiredLegend`     | Form marker mode: optional, required, none   |
| `Field`, `FieldError`, `Input`, `Textarea`             | Label, description, error, and text          |
| `Select`, `Checkbox`, `Switch`                         | Choice controls                              |
| `Tabs`, `Menu`                                         | In-page sections and action menus            |
| `Dialog`, `Sheet`                                      | Modal decision and side context              |
| `Toast`, `ToastRegion`                                 | Messages that stay until dismissed           |
| `RestrictedState`                                      | Forbidden rows, without naming them          |
| `PageHeader`, `SectionHeader`, `Card`, `List`          | Page and section layout                      |
| `ThemeProvider`, `ThemeToggle`, `useTheme`             | `data-theme` and the theme control           |
| `Icon`                                                 | Decorative Lucide icon, `aria-hidden`        |

`classes` in `packages/ui/src/classes.ts` joins class names. Prefer it to string concatenation.

Props for each export are its TypeScript interface. Keyboard behavior, focus, accessible name, and the empty or error state:

| Export                        | Keyboard and focus                                                          | Accessible name                                           | Empty or error                                                      |
| ----------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------- |
| `Button`                      | Enter and Space activate the native button. Disabled and pending do not.    | Button text                                               | A danger action keeps its name in the text                          |
| `IconButton`                  | Enter and Space. The target is 44 by 44 CSS pixels                          | Required `label`. The icon is `aria-hidden`               | Pending sets `aria-busy` and ignores activation                     |
| `Form`                        | Native form submit                                                          | Optional `aria-label`. `required` mode shows `* Required` | Markers follow `optional`, `required`, or `none`                    |
| `Input`                       | Tab and typing                                                              | Label. Required fields set `aria-required`                | `error` is an alert and sets `aria-invalid`                         |
| `Textarea`                    | Tab and typing. Enter inserts a line break                                  | Label. Required fields set `aria-required`                | `error` is an alert and sets `aria-invalid`                         |
| `Select`                      | Arrows open and move. Enter selects. Escape closes and restores focus       | Field label. The selected row says "Selected"             | "No options", or `FieldError`                                       |
| `Checkbox`                    | Tab and Space. The label row is the target                                  | Label text                                                | `FieldError`                                                        |
| `Switch`                      | Tab, Enter, and Space. On and Off are words, plus `aria-checked`            | Label plus On or Off                                      | `FieldError`                                                        |
| `Tabs`                        | Arrows, Home, and End select a tab. Tab moves into the panel                | Tab label. The list name is `label`                       | "No sections", or a panel error                                     |
| `Menu`                        | Arrows move. Enter runs the item. Escape restores focus                     | Button text, or the icon-only trigger `label`             | "No actions."                                                       |
| `Dialog`, `Sheet`             | Focus moves in, Tab stays inside, Escape calls `onClose`, and focus returns | Title                                                     | An error alert, or "Nothing to show."                               |
| `Toast`                       | The dismiss button. The toast does not use a timer                          | Title and message. Dismiss is "Dismiss" plus the title    | Danger is an alert. An empty region says there are no notifications |
| `RestrictedState`             | Not a control. The sentence is in reading order                             | Title and message                                         | The message must not name the hidden record                         |
| `PageHeader`, `SectionHeader` | Actions are in tab order                                                    | Heading text                                              | `emptyMessage` is a status. `error` is an alert                     |
| `Card`, `List`                | Retry and rows are buttons. List arrows move the selection                  | Card heading, or the list `label`                         | `EmptyState`, or `ErrorState` with retry                            |
| `ProgressBar`                 | Not a control. Focus does not land on the bar                               | Required `label`                                          | Pair with a text stage label. Color is not the only status          |
| `WidgetFrame`                 | Actions and the error retry                                                 | Section title                                             | loading, empty, error, restricted, and ready                        |
| `ThemeToggle`                 | Compact: Enter cycles. Choices: arrow keys move the radios                  | The current theme and the next one, or "Theme"            | Disabled until the preference loads. A load error has Try again     |

`ThemeProvider` does not persist the choice and does not write `localStorage`. The web app saves `core.theme` with `PUT /settings/values/core.theme` and `{ "value" }` only, so the server uses the user scope. A null preference removes `data-theme`, and the stylesheet follows `prefers-color-scheme`.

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

`AppShellFrame` shows Home, Apps, Switcher, Search, and Settings when the caller may open Settings. `settingsHref` chooses that destination (`/settings` or `/settings/units`). The phone bar is that list and stops at five items. Pinned modules render in the desktop sidebar only. `linksForEnabledModules` is not the phone tab bar. The web app shows Settings to every signed-in member. Members open Units. Instance admins open the settings home, which includes Modules and Units.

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

Shared fields include label, optional help, a minority-set marker, error text, and pending/saved status. Modules compute domain validation. The field renders it.

Text, textarea, and select labels float. An empty unfocused field keeps the label inside like a placeholder. Focus, a value, or browser autofill shrinks the label and moves it to the top edge, including the minority-set marker. An example placeholder appears only after the label has moved up. Date, time, and other controls that always show content keep the label raised. Help text sits below the field so it does not collide with the floating label. `labelContext` adds visually hidden text to the accessible name, such as a row number, without changing the floating label. `Textarea` `autoGrow` starts at `rows` and grows with the typed text. Checkboxes, switches, radio buttons, file inputs, and the command palette keep their existing labels.

`Form` takes `markerMode`:

- `optional` shows a muted `(optional)` on fields that are not required. Use it when most fields are mandatory.
- `required` shows a muted `*` (`aria-hidden="true"`) on required fields and a compact `* Required` legend. Use it when most fields are optional.
- `none` skips per-field markers. Use it when every field is required, and as the default outside a form.

Required controls still set `required` and `aria-required="true"` in every mode. Danger color (`text-danger`) is reserved for validation errors. Do not mark an untouched required label in red.

Client checks are not the security check. The API still validates.

Dirty forms participate in the unsaved-work prompt from [UX.md](UX.md). Draft persistence is `sessionStorage` for non-sensitive values only. Shared form components MUST NOT write `localStorage`.

## 7. Dialogs and sheets

Dialogs are for short decisions. Sheets are for secondary context. Full pages are for long editing.

`Dialog` is centered on every screen size, with margin around the panel. The panel scrolls when its content is taller than the screen. Actions sit in one row at the bottom, aligned to the right: Cancel first, then the primary or destructive action. Callers pass those buttons as `actions`, including a submit button for a form in the dialog. `actionRow` replaces that row when the dialog needs different buttons. Escape, the backdrop, and Cancel call `onClose` and do not confirm.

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

Components read `bg-background`, `text-foreground`, `text-muted`, `bg-surface`, `border-line`, `text-danger`, `text-warning`, and `text-success`. They look correct in light, dark, and system because those utilities follow the variables in [UI.md](UI.md). They do not read `prefers-color-scheme` themselves. `ThemeProvider` is the one place that reads it, and only to set `data-theme`.

Icons are Lucide components. `Icon` sets `aria-hidden`, stroke width 2, and a size of 16, 20, or 24. An icon-only control is `IconButton` with a `label`.

## 13. Changes

`@vita/ui` is Core. A breaking prop change updates this document and the `vita-ui-development` skill, and migrates callers in the same PR. Modules do not copy a component locally to avoid a shared fix.

## 14. Related documents

- [UX.md](UX.md) — drawer, switcher, workspace, disabled, locked, hidden.
- [UI.md](UI.md) — tokens, theme setting, Lucide.
- [MODULES.md](MODULES.md) — how a module registers routes and widgets.
- [ARCHITECTURE.md](ARCHITECTURE.md) — the services behind the shell.
