# Vita User Experience Architecture

> **Status:** Foundational proposal for product and repository review  
> **Purpose:** Define how Vita behaves as a unified platform of independent applications.  
> **Scope:** Interaction and information architecture, not final visual styling.

## 1. Experience vision

Vita should feel like a coherent health and wellness environment made of focused applications. Users should be able to move naturally between modules without losing their place, while still understanding which application they are using.

The experience should be:

- Modular without feeling fragmented.
- Discoverable without overwhelming navigation.
- Consistent globally while allowing each module to serve its own domain.
- Responsive across desktop, tablet, and mobile/PWA.
- Personalized without compromising privacy or security.
- Accessible and predictable.

## 2. Three navigation layers

### Global navigation

Global navigation belongs to Vita and remains consistent across modules. It provides access to:

- Home/dashboard.
- App drawer.
- App switcher or recent workspaces.
- Universal search/command palette.
- Notifications, where implemented.
- User profile and settings.

The global shell must not list every module as a permanent top-level item. It should provide a compact route to pinned/recent applications and the complete app drawer.

### Module navigation

Each module owns its internal destinations, navigation hierarchy, tabs, filters, and record views. The module should remain recognizable within the Vita shell.

### Contextual actions

Actions related to the current screen, selected record, or active workflow should be available in context. For example, a recipe may expose Edit, Add to Meal Plan, Check Pantry, Add Ingredients to Shopping List, or Log Meal where permissions and integrations allow.

These three layers must complement one another rather than compete for space.

## 3. Responsive application shell

### Desktop

The desktop shell may use a persistent global sidebar or compact header with:

- Vita/Home.
- App drawer.
- Pinned applications.
- Recent/app switcher access.
- Global search/command palette.
- Notifications and profile/settings.

The shell should be collapsible where appropriate. Module-specific navigation belongs within the module workspace.

### Mobile and PWA

Mobile navigation must prioritize the current task and preserve screen space. A bottom navigation bar should contain only a small number of high-value global destinations (typically no more than four or five). It should not attempt to display every installed module.

The app drawer, app switcher, and command palette may use full-screen views, sheets, or overlays appropriate to the device. Controls must be touch-friendly and keyboard/screen-reader accessible.

The exact breakpoint and navigation component behavior belongs in `UI.md` and `COMPONENTS.md`.

## 4. Home and dashboards

The dashboard is the user's home surface, not the app drawer.

Each user should have a personal dashboard, subject to the approved household/privacy model. Dashboard templates are starting arrangements, not permanent restrictions.

Users should be able to:

- Start with a recommended template.
- Customize the template.
- Reset to the original template.
- Start with a blank dashboard.
- Select another template.
- Add, remove, rearrange, resize, and configure widgets.
- Create additional dashboards if supported by the implementation plan.

Possible future dashboards include Daily, Nutrition, Fitness, and custom arrangements. Do not require multiple dashboards in the first release if the foundation can preserve that future capability.

### Widgets

Widgets may be contributed by individual modules or combine information from multiple modules. For example, a meal-planning widget could compare a planned recipe with Pantry inventory and identify missing ingredients.

Every widget must respect the same access rules as its underlying data. A hidden or locked module must not leak its data through a dashboard, search result, cached response, notification, or command suggestion.

Widget states must include loading, empty, error, restricted/unavailable, and normal data states. A missing optional module should produce a graceful explanation or omit the integration, not break the entire dashboard.

## 5. App drawer

The app drawer is the discovery and organization surface for installed, enabled, and accessible applications.

It should support:

- All applications.
- Categories.
- Recent applications.
- Pinned/favorite applications.
- Search by name, alias, or description.
- Application cards with icon, name, and concise description.
- Optional user-controlled organization.

Categories should be declared by modules and may overlap. For example, Exercise could appear under Fitness and Health. Categories are discovery aids, not rigid module dependencies.

Recent applications and pinned applications are different concepts: recent is usage history; pinned is an explicit user preference.

The drawer must only display modules the current user is allowed to discover/open.

## 6. App switcher and persistent workspaces

The app switcher is for returning to active or recently used application workspaces. It is not the same as the app drawer.

Switching away from Recipes while editing a recipe and returning to Recipes should restore the editing workspace rather than send the user to the Recipes landing page.

Where safe and supported, restoration should preserve:

- Current module destination.
- Selected record.
- Active tab or subview.
- Search query, filters, and sorting.
- Scroll position.
- Form values and draft state.
- Unsaved changes and validation state.

The module must indicate unsaved changes and follow a clear conflict/recovery policy. Restoration must re-check authorization and data freshness.

Initial implementation may support one active workspace per module per user. The architecture should not prevent multiple workspaces or named sessions later.

Provide clear distinctions between:
- Switching to another application.
- Navigating within the current application.
- Returning to a module's landing/list page.
- Closing or discarding a workspace.
- Resetting a workspace.

Never silently discard unsaved work.

## 7. Universal search and command palette

Vita should provide a universal discovery and action surface. It may be presented as a command palette, search overlay, or combined interface.

It should be able to discover:

- Applications.
- Module destinations and pages.
- Commands/actions.
- Domain records (recipes, ingredients, meals, etc.).
- Settings.
- Widgets, where useful.

Search should tolerate aliases, synonyms, partial words, common misspellings, singular/plural forms, abbreviations, and varied word order. Modules contribute aliases and searchable content; Core provides matching, ranking, and access filtering.

Examples of aliases:
- Shopping Lists: Shopping, Groceries, Grocery List, Buy List.
- Meal Planning: Meal Prep, Weekly Meals, Menu Planner.
- Food Log: Food Diary, Meal Journal, Nutrition Log.

These are illustrative. Maintain aliases as metadata and allow them to evolve.

### Context-aware command suggestions

When opened from a module or record, the palette should prioritize relevant commands. It may also allow broader discovery across Vita.

For example, “Add ingredient” while editing a recipe can use the active recipe as context. From the Recipes list, it can ask the user to choose a recipe. From Pantry, it should not silently act on an unrelated recipe; it can explain the context requirement or offer a separate Pantry action.

Command matching and command execution are separate. Ambiguous or consequential actions require explicit confirmation or additional context.

A desktop shortcut such as Ctrl+K may be used if it does not conflict with the existing application. Mobile should provide an accessible search/action entry point.

## 8. Cross-module workflows

Modules are independent but can participate in connected workflows.

Example: recipe-to-meal workflow:

1. User opens a recipe.
2. User adds it to a meal plan.
3. Meal Planning references the recipe through its public contract.
4. User checks ingredient availability in Pantry.
5. Missing ingredients can be added to a selected Shopping List.
6. After the meal, the user can log consumption in Food Log.

Each step should be explicit and understandable. Optional modules may be unavailable. The user must not be forced through a workflow simply because integrations exist.

## 9. Visibility, enablement, and locking

The product must define separate states:

- **Disabled:** An administrator has not made the module available to the environment/household.
- **Hidden:** A user chooses not to display the module in their own navigation or discovery surfaces.
- **Locked:** A user or administrator applies an additional access/visibility restriction according to the product's permission model.
- **Pinned:** A user marks the module as a favorite.
- **Recent:** The module appears due to recent use.

The exact semantics of “locked” require owner approval. It must not be treated as a decorative UI state. If locking means restricting access to data, backend authorization must enforce it. If it means only hiding the interface behind a local unlock gesture, document the security limitations and do not imply that it protects server data.

Hidden or locked module data must not appear in widgets, search, commands, notifications, global counts, or cross-module summaries unless the user is explicitly authorized to access it.

## 10. Settings and personalization

Settings should be organized into clear scopes:

- Vita/platform settings.
- Household/administrator settings.
- Personal user preferences.
- Module-specific settings.
- Dashboard and widget settings.

Users should not be shown settings they cannot change. Module settings should use common Vita components and validation conventions.

## 11. Accessibility and interaction behavior

All primary workflows must support keyboard navigation, visible focus, screen readers, adequate touch targets, and understandable labels. Do not communicate status through color alone.

Dialogs and sheets must manage focus correctly, provide an obvious dismissal path, and warn before destructive or unsaved-work loss.

Motion should communicate state changes rather than decorate every interaction. Respect reduced-motion preferences.

## 12. Empty, loading, error, and unavailable states

Every major screen and widget should define:

- First-use empty state with a useful next action.
- No-results state.
- Loading state that avoids unnecessary layout shifts.
- Recoverable error state with retry or next step.
- Permission-restricted state that does not reveal protected data.
- Unavailable integration state when an optional module is disabled or absent.

Do not present a blank screen when a module has no records.

## 13. Notifications

Notifications should be actionable and permission-aware. They must not disclose private data on lock screens or to users who lack access. Define user preferences, delivery channels, read/unread state, retention, and deep-link behavior before implementation.

## 14. Open UX decisions

Review the existing product and ask the owner to decide:

- Exact household and privacy model.
- Meaning and behavior of “locked”.
- Whether users can create multiple dashboards in the first release.
- Whether multiple workspaces per module are first-release or future scope.
- Exact mobile global navigation items.
- Notification scope and delivery.
- Whether module visibility is user-only or may be administrator-controlled.
- Workspace persistence duration and draft recovery behavior.

## 15. UX acceptance scenarios

The following scenarios should guide implementation and testing:

1. A user opens a recipe, edits it, switches to Pantry, then returns to the exact recipe editing workspace.
2. A user searches “groceries” and discovers Shopping Lists even if the module's formal name is unfamiliar.
3. A user invokes a context-dependent command without the required record and is prompted to select one rather than receiving a silent failure.
4. A user hides a module and its data no longer appears in their global discovery surfaces, subject to the approved hiding semantics.
5. A dashboard combines authorized data from Recipes, Meal Planning, and Pantry without exposing inaccessible records.
6. An optional module is disabled and the remaining modules continue to work.
7. A workspace is restored after a refresh, but access is revalidated before displaying its contents.
8. A module can be opened directly from a search result or deep link without bypassing authorization.
