# Vita User Experience

> **Status:** Accepted UX specification, reconciled on 2026-12-21 and with the locked Core v2 decisions on 2026-12-25. Core Foundation index: [core-foundation.md](core-foundation.md).
> **Visual tokens and components:** [UI.md](UI.md) and [COMPONENTS.md](COMPONENTS.md).
> **Contracts:** [MODULES.md](MODULES.md). **Product scope:** [DESIGN.md](../DESIGN.md).

## 1. Experience

Vita should feel like one household product made of focused modules. People can move between modules without losing their place, and they can tell which module they are in.

The shell is a web app and an installable PWA. Flutter is not part of Phase 1.

Kitchen screens stay complete when every health module is disabled.

## 2. What the shell does today

`apps/web` renders the global shell from this document. Desktop navigation collapses and lists Home, Apps, Switcher, Search, and Settings. The phone and PWA bottom bar uses those same destinations and never more than five. It does not list every module. Apps opens the drawer. Switcher returns to an open workspace. Search opens the command palette. Signed-in members and instance admins both see Settings. Members open it to view unit systems. Instance admins also use Settings → Modules.

The drawer lists enabled modules the person may see, grouped by manifest categories, with search by name, alias, and description. Recent modules and pinned modules are separate lists. Pins and open workspaces are the user settings `core.pinnedModules`, `core.recentModules`, and `core.openWorkspaces`.

Home is a dashboard of widgets from `GET /widgets`. A disabled module is absent from the drawer, the switcher, the palette, widgets, and search. Opening it by URL says it is turned off. That is Disabled. Locked and Hidden stay separate words and are not built as a PIN prompt or a private area. Instance admins toggle modules under Settings.

## 3. Three navigation layers

**Global.** Home, app drawer, app switcher, search and command palette, settings, and notifications when those exist. The shell MUST NOT pin every installed module as a permanent top-level item. It offers pinned and recent modules plus the drawer.

**Module.** Destinations, tabs, filters, and records inside the module. The module stays recognizable inside the shell.

**Contextual.** Actions on the current record, such as Edit, Add to meal plan, Check pantry, Add to shopping list, or Log meal, when the permission check and the other module allow it.

The layers share the screen. They do not each repeat the full module list.

## 4. Responsive shell

**Desktop.** A collapsible global sidebar or compact header: Vita home, app drawer, pinned apps, switcher, search, settings. Module navigation sits in the workspace, not in a second global list of every module.

**Phone and PWA.** The bottom bar holds a few global destinations (no more than five). It does not list every module. The drawer, switcher, and command palette may be full-screen sheets. Targets are touch-sized. The breakpoints and components are in [UI.md](UI.md) and [COMPONENTS.md](COMPONENTS.md).

The phone bottom bar is the global destinations above. Do not add modules to that bar.

## 5. Home and widgets

Home is a dashboard, not the app drawer. The first release can be one dashboard per user if the stored layout can later hold more than one. Templates are starting points: apply, customize, reset, or start blank.

Widgets come from modules through the widget contract. A widget that needs Pantry and Meal Planning calls both services. If one module is disabled, the widget explains the gap or hides that part. It does not blank the whole dashboard.

Every widget uses the same access rules as the records. For the signed-in user, a disabled, locked, or hidden module contributes no rows, counts, or titles. States are loading, empty, error, restricted, and ready.

## 6. App drawer and app switcher

**Drawer** is discovery: enabled modules the user is allowed to see, grouped by categories modules declare. Categories may overlap. Support search by name, alias, and description. Recent use and pins are different: recent is history, pin is an explicit favorite.

**Switcher** returns to a workspace already open. It is not a second drawer. Leaving Recipes while editing, then coming back, restores that editing workspace instead of the recipe list.

The drawer, the switcher, main nav, and default lists omit:

- modules an admin has disabled for this household or this person
- modules this user has hidden
- the contents of a module this user has locked and not unlocked this session

Hidden modules are opened only from the tucked-away private area in section 8. They are not a row in the drawer with a dimmed style.

## 7. Workspaces and drafts

Switching modules, refreshing, and coming back through the switcher restore server-side `WorkspaceState` for that user and module: destination, selected record, tabs, filters, sort, and scroll or view state. Restoration re-checks authorization and refetches records that may have changed.

The module tells the shell when there is unsaved work. The shell asks before discarding it. Closing a workspace, resetting it, navigating inside the module, and switching apps are different actions. Label them differently.

One workspace per user per module is enough at first. Do not design the store so a second workspace is impossible.

**Drafts.** Non-sensitive text the person has not saved MAY live in `sessionStorage` (`vita.draft.<moduleId>.<draftId>`). Clear it when the save succeeds. Do not put drafts in `localStorage`. Do not put credentials, tokens, food-log notes, symptoms, or private shopping items in either browser store. Those fields stay in memory until an authorized save. On a shared device, `sessionStorage` goes away with the browser session. `localStorage` would not.

## 8. Disabled, locked, and hidden

Use these words only in these meanings. [ARCHITECTURE.md](ARCHITECTURE.md) and [MODULES.md](MODULES.md) match this section.

### Disabled

An administrator turns the module off for the whole household. Later per-person availability, if it is added, stays distinct from Locked and Hidden. Household `ADMIN` role scope is still open.

A disabled module is not available. It has no route that returns data, no nav entry, no drawer row, no switcher entry, no command, no widget, and no search hit for the people it is disabled for. The stored rows remain.

Phase 1 ships the household-wide form: Settings → Modules, backed by `InstanceModule.enabled`, for instance admins. While the product has one household, that switch is the household switch. Do not imitate a later per-person control by hiding a nav link in the client.

### Locked

Device-level UI privacy, Phase 3, layered on top of authorization. The user sets a PIN or password. Opening the module requires that secret again, even when the device and the Vita session are already unlocked. The point is a sensitive app left open on a shared screen.

Unlock lasts for the session or for a time the user sets. Unlock does not grant rights `AuthorizationService` would deny, and it does not change other members' view of the module. Until unlock, that user's widgets, search, commands, and summaries omit the module's records.

### Hidden

Device-level UI privacy, Phase 3, layered on top of authorization. The user tucks the module away. It is not shown in main nav, the app drawer, the switcher, or default lists. The user reaches it through a tucked-away private area, not by guessing a URL that renders it in the normal shell. Hidden can be combined with Locked: the private area still asks for the PIN or password. Discreet notifications never name a Hidden module.

Other household members who have not hidden it still see it in their drawer. Hidden is not Disabled.

Phase 1 does not build Locked, Hidden, or the private area. Phase 1 does build admin disable for the household, and it stores Locked and Hidden on `UserModulePrivacy` so they are not collapsed into `enabled`. A flag set for one member does not change what another member sees.

## 9. Search and commands

One palette can search apps, destinations, records, commands, settings, and widgets. Core matches aliases, plurals, and misspellings. Modules supply the aliases. Examples: Shopping Lists ↔ groceries; Meal planning ↔ meal prep; Food log ↔ food diary.

From a recipe, "Add ingredient" uses that recipe. From the recipe list, the palette asks which recipe. From Pantry, it does not change a recipe. It can offer "Add pantry item" instead.

Matching and running are separate. Destructive commands ask for confirmation. A result the user cannot open is not returned. Desktop may use a shortcut such as Ctrl+K or Cmd+K when it does not fight the browser. Phone has a visible search control.

## 10. Cross-module flows

Connected steps stay explicit. The person is not pushed through a flow because two modules are both on.

Recipe → meal plan → pantry check → shopping list → food log is the kitchen example in [DESIGN.md](../DESIGN.md). Each step calls the owning service. A bought shopping item restocks the pantry only through `shopping.item.purchased`, and only when the household has restock on and the shopper did not skip the item. The household can turn restock off. The default is on.

If a module is disabled, the remaining steps still work. The control that needed the missing module explains that it is unavailable.

## 11. Settings

Group settings by who they affect:

- Instance: unit systems and module enablement. Instance admins edit both. Signed-in members can view the effective unit systems. Members do not see module enablement.
- Household: restock pantry, learned defaults that belong to the household.
- User: theme, pins, and later Locked and Hidden.
- Module: unit system overrides. Instance admins edit them. Members see each module's effective value.
- Dashboard: widget layout.

Hide settings the person cannot change. Use the shared form components. Phase 1 has no per-user unit preference. Settings → Units is the screen for the instance defaults and module overrides, with an example conversion that follows those defaults.

## 12. Accessibility and states

Primary flows work from the keyboard, show focus, and have names for screen readers. Do not use color as the only status. Touch targets meet the sizes in [UI.md](UI.md). Respect reduced motion. Dialogs trap focus, restore it on close, and warn before discarding unsaved work.

Every major screen and widget defines a first-use empty state with a next step, a no-results state, a loading state that does not jump the layout, a recoverable error, a restricted state that does not describe the hidden record, and an unavailable state when an optional module is off. An empty module is not a blank page.

## 13. Notifications

Not part of the first shell. When they exist they carry a permission check, avoid private detail on a locked screen, and deep-link through the same authorization as a normal open. Delivery re-checks authorization. Discreet notifications never name a Hidden module. Delivery channels are still an open product choice.

## 14. Acceptance scenarios

1. Edit a recipe, switch to Pantry, switch back, and land in that same edit, after a fresh permission check.
2. Search "groceries" and open Shopping Lists.
3. Run "Add ingredient" with no recipe selected and get a prompt, not a silent no-op.
4. An admin disables a module and it disappears for the household. Its data is still in the database.
5. A user hides a module (Phase 3) and it leaves their nav, drawer, switcher, and default lists, while another member still sees it.
6. A user locks a module (Phase 3) and must enter a PIN or password to open it on an already unlocked device.
7. A dashboard shows meal plan and pantry data the user may see, and omits shopping items they may not see.
8. Turning Pantry off does not break Recipes.
9. Refresh restores the workspace or drops it when access is gone. It does not show the record first and check later.
10. A draft of a public recipe title survives a reload in the same tab via `sessionStorage` and is gone in a new browser session. It was never written to `localStorage`.
