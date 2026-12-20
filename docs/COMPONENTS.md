# Vita Shared UI Components

> **Status:** Foundational proposal for repository review  
> **Purpose:** Define the reusable component system used by Vita Core and every module.  
> **Scope:** Component responsibilities, contracts, states, accessibility, and ownership—not a final component-library implementation.

## 1. Goals

The shared component system ensures independently developed modules look and behave like parts of one product.

It should:

- Reduce duplicated UI logic.
- Provide accessible, tested interaction patterns.
- Enforce consistent visual tokens and responsive behavior.
- Separate platform components from domain-specific module components.
- Make it straightforward for Grok Build to create new screens without inventing new primitives.

The actual framework and component-library conventions must be discovered from the repository before implementation.

## 2. Component layers

### Platform shell components

Owned by Vita Core:

- Application shell.
- Global header/sidebar/mobile navigation.
- App drawer.
- App switcher.
- Universal search/command palette.
- Notifications surface.
- User/profile menu.
- Global settings navigation.

### Shared interaction components

Owned by the shared design system:

- Buttons and icon buttons.
- Links and navigation items.
- Inputs, textareas, selects, checkboxes, radio controls, switches.
- Form field wrappers and validation messages.
- Tabs and segmented controls.
- Menus, popovers, tooltips.
- Dialogs, drawers, sheets.
- Toasts and inline alerts.
- Loading indicators and skeletons.
- Empty, error, and restricted states.
- Pagination and filter controls.

### Content and layout components

- Page header and section header.
- Cards and panels.
- Lists and list rows.
- Data tables.
- Detail layouts.
- Responsive grids.
- Split panes.
- Breadcrumbs where useful.
- Badges and status indicators.
- Avatar/person indicators where appropriate.

### Dashboard components

- Dashboard canvas/grid.
- Widget container.
- Widget header/actions.
- Widget configuration surface.
- Widget resize/reorder affordances.
- Widget loading, empty, error, and restricted states.

### Module-level domain components

Modules may create domain-specific components (for example, recipe ingredient editor, pantry inventory row, exercise anatomy selector). These should compose shared primitives rather than duplicate platform components.

## 3. Component contract

Every shared component should document:

- Purpose and appropriate use.
- API/props and controlled/uncontrolled behavior.
- Events/callbacks.
- Keyboard behavior.
- Focus management.
- Responsive behavior.
- Visual states.
- Accessibility semantics.
- Loading/error/empty behavior where applicable.
- Testing requirements.

Avoid adding props that expose implementation details or create multiple ways to perform the same operation.

## 4. Navigation and application components

### Application shell

Provides the persistent Vita frame and global navigation. It must not own module-specific domain state.

### App drawer

Displays accessible applications, categories, favorites, and recent applications. It must respect installation, enablement, visibility, and authorization state.

### App switcher

Displays recent or active application workspaces and returns the user to the saved workspace. It must not be confused with the app drawer. Switching applications must not silently reset or discard module state.

### Module header/navigation

Provides the module identity and its internal navigation. Modules may customize the content and navigation structure but should use common patterns and shared tokens.

### Breadcrumbs and back navigation

Use only where they improve orientation. Browser back, in-module back, return-to-list, and app switching are distinct actions and must not be conflated.

## 5. Universal search and command palette

The palette should support:

- Search input with keyboard focus management.
- Grouped results (apps, destinations, records, commands, settings).
- Alias/fuzzy matching supplied by Core.
- Context-aware command suggestions.
- Keyboard navigation and selection.
- Clear descriptions and context requirements.
- Permission-aware unavailable states.
- Confirmation for consequential actions.
- Empty, loading, and no-results states.

The component presents results and user interaction. Core owns matching, authorization, context resolution, and command dispatch. A UI component must never directly execute an arbitrary module handler without going through the platform dispatcher.

## 6. Forms and data entry

Shared form components should support:

- Labels and help text.
- Required/optional indication.
- Validation and error summaries.
- Accessible field descriptions.
- Pending/saving/saved/error states.
- Dirty/unsaved-change detection.
- Keyboard and touch operation.
- Consistent field spacing and responsive layout.

Modules own domain validation rules; shared form components render the resulting state consistently.

Never rely exclusively on client-side validation for security or data integrity.

## 7. Dialogs, drawers, and sheets

Use dialogs for focused decisions or short tasks, drawers/sheets for contextual secondary surfaces, and full pages for substantial workflows.

All overlay components must:

- Manage focus on open and restore it on close.
- Support Escape/dismissal where safe.
- Prevent background interaction when modal.
- Have accessible names and descriptions.
- Avoid accidental dismissal of unsaved work.
- Fit mobile screens and account for device safe areas.

Destructive actions require clear language and an appropriate confirmation pattern.

## 8. Dashboard and widget components

The dashboard canvas owns layout and placement behavior. A widget owns its content and configuration interface.

Widget containers should provide a consistent frame, title, optional description, actions, loading/error/empty/restricted states, and resize/reorder affordances where supported.

Widget data must arrive through the authorized widget data contract. The component must not query module databases or assume that a user can access data merely because a widget is configured.

## 9. Feedback and status components

Define shared patterns for:

- Success confirmation.
- Warning.
- Error.
- Informational notice.
- Inline validation.
- Loading and progress.
- Empty states.
- Permission-restricted states.
- Offline or unavailable service states.

Messages should explain what happened and what the user can do next. Avoid exposing internal stack traces or private record details.

## 10. Tables, lists, and dense information

Data-heavy modules need consistent patterns for sorting, filtering, selection, pagination, and responsive overflow.

On mobile, prefer an appropriate stacked/list representation over forcing an unreadable desktop table into a narrow viewport. Preserve labels and context when changing layout.

## 11. Accessibility baseline

Shared components MUST provide:

- Semantic HTML or equivalent accessible roles.
- Keyboard operation.
- Visible focus.
- Correct accessible names and descriptions.
- Focus management for overlays.
- Screen-reader announcements for asynchronous feedback when appropriate.
- Adequate contrast and touch targets.
- Reduced-motion support.

A component is not complete until accessibility behavior is tested.

## 12. Testing and quality

Shared components should have:

- Unit tests for state and interaction.
- Accessibility checks.
- Keyboard interaction tests.
- Responsive visual tests.
- Loading/error/disabled state tests.
- Regression coverage for global navigation and overlays.

Modules should prefer shared components and add domain-specific tests for their composition.

## 13. Ownership and change management

The shared component library is owned by Vita Core/design-system maintainers. Modules may propose additions but should not fork a component locally to avoid a platform-level fix.

A breaking component API change requires a migration plan and updates to module-development skills and examples.

## 14. Open decisions

Audit the existing frontend and decide:

- Existing component framework/library and styling system.
- Whether a shared component package already exists.
- Token implementation and theme mechanism.
- Icon library.
- Accessibility test tooling.
- Visual regression tooling.
- Component documentation/storybook approach, if justified.

## 15. Related documents

- `UX.md` defines when and why components are used.
- `UI.md` defines visual tokens and styling.
- `ARCHITECTURE.md` defines the services behind navigation, commands, widgets, and search.
- `MODULES.md` defines how modules contribute routes and UI capabilities.
