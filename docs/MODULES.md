# Vita Module Contract

> **Status:** Accepted module specification, reconciled with the repository on 2026-12-21 and with the locked Core v2 decisions on 2026-12-25. Core Foundation index: [core-foundation.md](core-foundation.md).
> **Shipped behavior** is section 2. **Target contracts** are sections 3 through 14. Where they differ, section 2 is what the code does today and the later sections are what new platform work implements.
> Platform context: [ARCHITECTURE.md](ARCHITECTURE.md). Data ownership: [DATA_MODEL.md](DATA_MODEL.md). Product behavior: [DESIGN.md](../DESIGN.md).

The design test for every contract:

> Can a new module integrate with all nine systems through declarative registration, without a bespoke Vita Core change and without a private copy of a platform service?

## 1. The nine systems

| #   | System      | Module provides                           | Core provides                                    |
| --- | ----------- | ----------------------------------------- | ------------------------------------------------ |
| 1   | Application | Manifest, routes, lifecycle               | Discovery, enablement, shell                     |
| 2   | Workspace   | Serializer and restore                    | `WorkspaceState` per user and module             |
| 3   | Command     | Definitions and handlers                  | Registry, context, dispatch                      |
| 4   | Widget      | Definitions and data providers            | Placement and access-aware rendering             |
| 5   | Permission  | Declared permission ids                   | `AuthorizationService`                           |
| 6   | Event       | Published and consumed contracts          | Routing, versioning, retries                     |
| 7   | Search      | Providers that pre-filter                 | Matching and ranking                             |
| 8   | Settings    | Keys, types, defaults, scope              | Instance, household, module, and user resolution |
| 9   | Persistence | Its own `prisma/schema/<moduleId>.prisma` | One migration runner and the ownership lint      |

A module that does not need a system registers an empty list. It does not skip the manifest. It does not invent a parallel mechanism.

## 2. Registry that ships today

This is the Phase 1 registry on `main`. It is not a plugin loader. External packages at runtime are Phase 5.

### 2.1 Manifest

`ModuleManifest` is `ApplicationContract` in `@vita/contracts` (`packages/contracts`). `parseModuleManifest` reads it. `GET /modules` returns `ModuleSummary` from `@vita/types`, including `icon`, `categories`, `aliases`, route summaries, and setting summaries. It does not return command, widget, or search contracts. Those stay on their own routes.

| Field                  | Required | When omitted                            | Meaning                                                                                                              |
| ---------------------- | -------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `id`                   | yes      |                                         | Stable id. Lowercase kebab-case, at most 64 characters. Used in URLs and `InstanceModule.moduleId`.                  |
| `name`                 | yes      |                                         | Name shown to people.                                                                                                |
| `description`          | yes      |                                         | What the module is for.                                                                                              |
| `version`              | yes      |                                         | `major.minor.patch`.                                                                                                 |
| `platformVersion`      | no       | `"1"`                                   | Vita Core contract version. Any other value fails startup.                                                           |
| `icon`                 | no       | `"box"`                                 | Lucide icon name in kebab-case, such as `book-open`.                                                                 |
| `defaultEnabled`       | no       | `false`                                 | Initial `InstanceModule.enabled` when that row does not exist yet.                                                   |
| `categories`           | no       | `[]`                                    | Discovery categories, lowercase kebab-case.                                                                          |
| `aliases`              | no       | `[]`                                    | Alternate names and phrases used in search.                                                                          |
| `permissions`          | no       | `[]`                                    | Internal primitives such as `food_log:read` or `camera`. Duplicates are rejected.                                    |
| `defaultSensitivity`   | no       | `"STANDARD"`                            | Sensitivity applied to new records. Must be at least `mandatorySensitivity`.                                         |
| `mandatorySensitivity` | no       | `"STANDARD"`                            | Lowest sensitivity a user may set. Users may raise a record; they cannot go below this level.                        |
| `capabilities`         | no       | `[]`                                    | Optional user-facing actions mapped onto declared permission primitives.                                             |
| `accessProfiles`       | no       | `[]`                                    | Optional user-facing profiles mapped onto `capabilities`.                                                            |
| `routes`               | no       | `[]`                                    | Route declarations. See section 3.                                                                                   |
| `commands`             | no       | `[]`                                    | Command declarations. See section 6.                                                                                 |
| `widgets`              | no       | `[]`                                    | Widget declarations. See section 7.                                                                                  |
| `searchProviders`      | no       | `[]`                                    | Search providers. See section 10.                                                                                    |
| `settings`             | no       | `[]`                                    | Setting declarations. See section 11.                                                                                |
| `events`               | no       | `{ "publishes": [], "subscribes": [] }` | Event contracts. See section 9.                                                                                      |
| `notifications`        | no       | `{ "events": [] }`                      | Events eligible for Core notification delivery. Empty means none declared. See [notifications.md](notifications.md). |

A v1 manifest that only has `id`, `name`, `description`, `version`, and `permissions` still loads. Omission uses the default. An empty string or a wrong type is an error. Unknown fields, including unknown fields inside a declaration, are rejected so a typo is not dropped.

`defaultEnabled` is not the instance's current enabled flag. That flag is `InstanceModule.enabled`. Core inserts a row from `defaultEnabled` only when no row exists. A later startup leaves the stored row alone.

**Today** `GET /modules` returns those permission strings and does not authorize the caller. **Target** (section 8) is that the same strings are what `AuthorizationService` checks. Do not add a second permission vocabulary. The nine contract types are exported from `@vita/contracts`. The event bus (section 9), settings (`/settings/values`), and the command, widget, search, and workspace registries (section 2.8) are in the API.

### 2.2 Catalog

The registry loads manifests at startup.

1. `apps/api/modules/<id>/module.json` for modules that ship with the API.
2. `packages/<id>/module.json` for a workspace package that opts in.

The folder name and `id` match. A package without `module.json` is a library and is skipped. An invalid `module.json` stops startup. The same id from both places stops startup.

Shipped manifests:

| id              | Starts enabled on a new instance | Permissions                         |
| --------------- | -------------------------------- | ----------------------------------- |
| `recipes`       | yes                              | `recipes:read`, `recipes:write`     |
| `pantry`        | yes                              | `pantry:read`, `pantry:write`       |
| `meal-planning` | yes                              | `meal_plan:read`, `meal_plan:write` |
| `shopping`      | yes                              | `shopping:read`, `shopping:write`   |
| `food-log`      | yes                              | `food_log:read`, `food_log:write`   |
| `sample`        | no                               | `sample:read`, `sample:write`       |

`sample` is the reference module for the nine contracts. It starts disabled. It registers routes, commands, a widget, search, a setting, `sample.note.saved`, and `apps/api/prisma/schema/sample.prisma`. It is not a kitchen feature. Core does not branch on its id.

The "starts enabled" bit is `defaultEnabled` on that module's manifest. Kitchen manifests set `true`. `sample` sets `false`. A row that already exists is left alone on startup, so a restart does not turn a module back on or off. Core does not keep a list of module ids.

### 2.3 How a module is added today

1. Add `module.json` in one of the two catalog roots.

```json
{
  "id": "notes",
  "name": "Notes",
  "description": "Household notes kept with the kitchen.",
  "version": "0.1.0",
  "defaultEnabled": false,
  "permissions": ["notes:read", "notes:write"]
}
```

2. Add a Nest controller. Mark it with `@RequireModule('<id>')` from `apps/api/src/registry/require-module.ts`.

3. Import that controller from a Nest module that `AppModule` loads. One global guard checks `@RequireModule`. Routes without it, including `GET /`, `GET /health`, and `GET /modules`, stay available.

4. Read and write through a repository. Shared entities use `apps/api/src/repository/`. A module repository may call a shared repository. It does not import another feature module.

5. Restart the API so it reads the new file. Enabling or disabling an already registered module does not need a restart.

6. When the manifest declares events, export the handlers and add them to `apps/api/src/events/event-catalog.ts`. Startup fails if a declaration and a handler do not match. That file is the composition root. The bus does not special-case module ids.

7. Commands, widgets, and search providers follow the same rule. Export the handler and list it in `apps/api/src/commands/command-catalog.ts`, `apps/api/src/widgets/widget-catalog.ts`, or `apps/api/src/search/search-catalog.ts`. A declaration without a handler, or a handler without a declaration, stops startup. Registering the same contract again is one entry. A failed bind does not leave a partial catalog.

Set `defaultEnabled`. Omitted v2 fields use the defaults in section 2.1. Do not edit Core to name the new id.

### 2.4 Enable and disable HTTP

`GET /modules` returns every registered module, including disabled ones, sorted by id. `permissions` is always an array.

`PATCH /modules/:id` with `{ "enabled": true }` or `{ "enabled": false }` changes one module. Anything else is `400`. An unknown id is `404` with `Module <id> is not registered.` A bad id shape is `400`.

The patch requires an instance admin. `User.role` is that role. `HouseholdMember.role` is not. `AdminGuard` (`apps/api/src/registry/admin.guard.ts`) uses the session user. No session is `401` `Authentication is required.` An instance member is `403` `Admin role is required.` An instance admin is allowed even when their household role is `MEMBER`. Login is documented in [auth.md](auth.md).

If enabled state cannot be read, module routes and `GET /modules` return `503` with `Module registry could not read enabled state: ...`. `GET /health` still responds. The error redacts `postgresql://` and `redis://` URLs. The registry does not guess a default after startup has finished.

A `@RequireModule` route returns `404` when the module is disabled or not registered (`Module <id> is disabled.` or `Module <id> is not registered.`). `404` is used so a disabled module is not presented as a permission failure. `403` stays the admin check.

This instance-wide switch is the Phase 1 form of **Disabled** for the single household. It is not Locked and it is not Hidden. See section 13.

### 2.5 Unit settings that ship today

Volume, weight, and length each have an instance default, `IMPERIAL` or `METRIC`. There is no per-user unit preference in Phase 1. First-run setup writes the three keys from the browser locale, an explicit `unitSystem` preset, or per-dimension fields. The web setup wizard shows those three defaults after the admin account step, pre-selected from the browser region, and submits the admin's choices. See [auth.md](auth.md).

`GET /settings/unit-system` requires a signed-in member. `PATCH /settings/unit-system` and `PATCH /settings/unit-system/modules/:id` require an instance admin. Module overrides live on `InstanceModule` and are null to inherit. `resolveUnitSystemForDimension` in `@vita/units` applies a recipe or item override, then the module override, then the instance default. Unknown module ids are `404`. Values other than `IMPERIAL` and `METRIC` are `400`.

Settings → Units in the web app reads that endpoint. Instance admins change the three instance defaults, apply an Imperial or Metric preset, and set or clear each module dimension. Clearing a dimension sends `null` (`Inherit instance default`). Signed-in members open the same screen and see the effective values. The example conversion uses `@vita/units` in the browser and follows the instance defaults for volume, weight, and length.

Those keys are the instance tier and the module tier of unit settings (section 11). Do not add a second unit store. Other declared settings use `GET` and `PUT /settings/values/:key`. Unit keys are rejected there.

### 2.6 Web shell today

The shell reads `GET /modules` through `createApiClient` in `packages/core`. Global navigation is Home, the app drawer, the workspace switcher, search, and Settings. The phone bottom bar is those destinations, at most five, and does not list modules. `GET /modules` includes `icon`, `categories`, `aliases`, `routes`, and `settings` so the drawer and palette can group and search without a second catalog. A disabled module is left out of the drawer, switcher, palette, widgets, and search. Opening it by URL says it is turned off. An unregistered id says no module has that id.

Home loads `GET /widgets` and `POST /widgets/:id/data`. The palette uses `GET /commands/match` and `GET /search`. Workspace restore uses `GET` and `PUT /workspace/:moduleId` and checks authorization again on the server. Non-sensitive drafts use `sessionStorage` at `vita.draft.<moduleId>.<draftId>`. The shell does not write `localStorage`.

Instance admins use Settings → Modules, which calls `setModuleEnabled`. Settings → Units is available to every signed-in member. Members see the effective unit systems and cannot change them. A member who opens `/settings` is sent to `/settings/units`. `/users` stays limited to instance admins. The browser uses `NEXT_PUBLIC_API_URL`. `WEB_ORIGIN` is the CORS origin and includes the port.

### 2.7 Stored enablement

`InstanceModule` is the enablement table. UUID primary key, unique `moduleId`, `enabled`, nullable unit overrides, `createdAt`, `updatedAt`. No `deletedAt`. A catalog id that disappears is ignored and logged, not deleted. Column rules: [data-conventions.md](data-conventions.md).

### 2.8 Command, widget, search, and workspace HTTP

These routes are for the shell. They require a session (`401` when it is missing). The user and active household come from that session. A client `userId` is not accepted. A client `householdId` that does not match the session is `403`. Disabled modules are absent. Phase 1 does not apply Locked or Hidden here.

| Method | Path                     | Behavior                                                                                                                                                   |
| ------ | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/commands`              | Commands the member may run.                                                                                                                               |
| GET    | `/commands/match?q=`     | Ranked matches. Does not run a command, including an exact or fuzzy match and including `confirm: true`.                                                   |
| POST   | `/commands/:id/dispatch` | Runs one command after authorization, input validation, context policy, and confirm.                                                                       |
| GET    | `/widgets`               | Widget definitions the member may load.                                                                                                                    |
| POST   | `/widgets/:id/data`      | Provider data. States are `loading`, `empty`, `error`, `restricted`, and `ready`. Rows, titles, snippets, and counts the caller cannot access are omitted. |
| GET    | `/search?q=`             | Ranked hits across providers. Aliases, singular and plural, and fuzzy matching. Forbidden rows are absent.                                                 |
| GET    | `/workspace/:moduleId`   | Restored state, or `{ "status": "landing", "reason" }` when the saved JSON is invalid, an unknown version, or not allowed.                                 |
| PUT    | `/workspace/:moduleId`   | Saves the signed-in user's `default` workspace for that module.                                                                                            |

`input` and widget `configSchema` are flat field schemas. A field is `"string"`, `"number"`, or `"boolean"`, or `{ "type", "required", "nullable" }`. `required` defaults to true. `nullable` defaults to false. An empty object means there are no fields. Extra fields are rejected. A missing required command field returns `prompt` and does not run the handler. A widget config that fails validation or names another `configVersion` is discarded and the default is used.

Dispatch of a disabled module's command, and data for a disabled module's widget, are `404`. Search does not query that module.

## 3. Application contract (target)

Every module MUST have a stable id, name, description, icon, `version`, `platformVersion`, categories, search aliases, a domain boundary, `defaultEnabled`, and the capability lists in section 1.

`icon` is a Lucide icon name ([UI.md](UI.md)).

This is the same `module.json` as section 2.1. Do not add a second manifest file.

```json
{
  "id": "recipes",
  "name": "Recipes",
  "description": "Create, edit, and search recipes.",
  "version": "0.1.0",
  "platformVersion": "1",
  "icon": "book-open",
  "defaultEnabled": true,
  "categories": ["kitchen"],
  "aliases": ["cookbook", "cooking"],
  "permissions": ["recipes:read", "recipes:write"],
  "routes": [],
  "commands": [],
  "widgets": [],
  "searchProviders": [],
  "settings": [],
  "events": { "publishes": [], "subscribes": [] }
}
```

Handlers are TypeScript next to the manifest, exported under those ids. Startup fails closed when the two sides disagree.

### Routes

A route object in `routes` uses `RouteDeclaration` in `@vita/contracts`:

| Field              | Meaning                                                             |
| ------------------ | ------------------------------------------------------------------- |
| `id`               | `<moduleId>.<name>`                                                 |
| `path`             | Absolute path, such as `/recipes/:id`                               |
| `label`            | Display label                                                       |
| `aliases`          | Phrases for search. May be empty.                                   |
| `permission`       | A permission this module declares                                   |
| `deepLink`         | Whether the route may be opened directly                            |
| `workspaceRestore` | `restore` keeps this destination. `landing` opens the safe landing. |
| `parent`           | Another route id on this module, or omit it for a top-level route   |

Opening a deep link re-checks authorization.

`@RequireModule` stays the enablement gate. The permission check is `AuthorizationService`, not a second decorator family per module.

## 4. Declarative registration

Core discovers every manifest in the two catalog roots and builds its registries from those declarations.

- Adding a module MUST NOT require an edit to Vita Core, and Core MUST NOT keep a list of module ids.
- `defaultEnabled` is the only initial enablement. Kitchen manifests set `true`. `sample` and optional modules set `false`.
- Existing `InstanceModule` rows win over `defaultEnabled`.
- Core does not branch on `if (moduleId === 'recipes')` for platform services. Domain behavior stays in the recipe service, which other modules call with an explicit `moduleId`.
- Partial registration is a startup error.

Lifecycle:

1. Discover manifests.
2. Validate fields, ids, and `platformVersion`.
3. Resolve required dependencies. Optional dependencies may be disabled.
4. Register routes and the other eight systems, or fail the module.
5. Apply migrations only through the Core runner ([DATA_MODEL.md](DATA_MODEL.md)).
6. Honor admin enablement and, from Phase 3, that user's Locked and Hidden state.
7. On disable, unregister capabilities and keep data.

Recipes stay useful when Pantry is disabled. "Check pantry" is an optional integration.

## 5. Workspace contract

Core stores one `WorkspaceState` per user per module under `workspaceKey` `default` ([DATA_MODEL.md](DATA_MODEL.md)). `GET` and `PUT /workspace/:moduleId` read and write it for the signed-in user. The TypeScript shape is `WorkspaceContract` in `@vita/contracts`. The module provides:

- `serialize()` → versioned JSON: destination, selected record, tabs, filters, sort, scroll.
- `restore(json)` → validated state, or a safe landing when the version is unknown, the record is gone, or the caller is not allowed to see it.
- A way to report unsaved work so the shell does not discard it silently.

The JSON MUST NOT contain credentials, tokens, food-log notes, symptoms, or private shopping content.

**Drafts.** Short-lived non-sensitive form text MAY be stored in `sessionStorage` at `vita.draft.<moduleId>.<draftId>`. Clear the key on successful save. Never use `localStorage` for drafts or workspace. Sensitive fields stay in component state or in an authorized server write. Shared devices must not keep them after the tab session ends.

Restoring state is not authorization. The server checks again.

## 6. Command contract

A command id looks like `recipes.add-ingredient`.

| Field                        | Required                                        |
| ---------------------------- | ----------------------------------------------- |
| `id`, `title`, `description` | yes                                             |
| `aliases`                    | yes, may be empty                               |
| `moduleId`, `category`       | yes                                             |
| `contexts`                   | `global`, `module`, `route`, `selection`        |
| `permission`                 | a declared permission id                        |
| `input`                      | schema validated on the server                  |
| `contextPolicy`              | `resolve`, `prompt`, or `unavailable`           |
| `confirm`                    | true for destructive or hard-to-undo actions    |
| handler                      | exported under `id`. Not a `module.json` field. |

Those columns are `CommandContract` in `@vita/contracts`. `input` is the flat field schema in section 2.8. The dispatcher validates it before the handler runs.

Policies:

1. **resolve** — run when the required record is unambiguous and the permission check allows it.
2. **prompt** — ask the user for the missing record or input.
3. **unavailable** — explain why. Do not fail silently.

"Add ingredient" while a recipe is open uses that recipe. From the recipe list it prompts. From Pantry it does not write a recipe. Pantry offers its own command.

Core searches commands. Core does not execute a fuzzy match automatically. The dispatcher checks `AuthorizationService` before the handler runs. A disabled module's commands are not offered to people the module is disabled for. A hidden or locked module's commands stay out of that user's palette until the user has reached the module through the rules in section 13.

## 7. Widget contract

| Field                                            | Required                                                    |
| ------------------------------------------------ | ----------------------------------------------------------- |
| `id`                                             | `<moduleId>.<name>`                                         |
| `title`, `description`, `icon`                   | yes                                                         |
| `sizes`                                          | subset of `sm`, `md`, `lg`                                  |
| `configSchema`, `defaultConfig`, `configVersion` | yes                                                         |
| `permission`                                     | yes                                                         |
| data provider                                    | returns rows already authorized. Not a `module.json` field. |

Those fields are `WidgetContract`. `icon` is a Lucide kebab-case name. `sizes` is a non-empty subset of `sm`, `md`, and `lg`. `configVersion` is an integer greater than or equal to 1.

States: loading, empty, error, restricted, ready. A missing optional module omits the integration or explains it. It does not break the dashboard.

The provider MUST NOT query another module's tables. Combined widgets call each owner's service and check each source. Disabled, locked, and hidden follow section 13 for the viewer. Record-level rules still apply. A shopping widget does not include items the viewer cannot see.

## 8. Permission contract

Modules declare permissions. They do not implement a role system.

Permission ids stay lowercase: `food_log:read`, `pantry:write`, `camera`. Each id is declared by one module. Core evaluates them.

```ts
interface AuthorizationRequest {
  userId: string;
  householdId: string | null;
  moduleId: string;
  permission: string;
  resource?: { type: string; id: string };
}
```

`PermissionContract` and `AuthorizationRequest` are exported from `@vita/contracts`. `AuthorizationService` in the API is the only check. Core v2 evaluates ownership, sharing, access profiles, and delegated management behind that service. Internal `<module>:read` / `<module>:write` primitives remain beneath those profiles. Call sites stay on the service. A call that omits record ownership keeps the household collaborative default until the module adopts Core v2.

`AuthorizationService.authorize` takes an `AuthorizationRequest` whose `userId` and `householdId` come from the server session, plus the session's active household. A client `householdId` that differs is rejected. Do not copy a client household id into the request.

**Phase 1 policy**

- Unauthenticated: deny.
- Module disabled for this principal: deny.
- Not an active member of the active household: deny.
- `resource.type === 'shopping-item'` and the shopping visibility hook says the caller cannot see it: deny.
- Otherwise, if `permission` is declared by that enabled module: allow.

That open allow is the Kitchen default. It is not "skip the service". Core v2 replaces the allow with Personal and Household ownership, sharing, access profiles, delegated management, and mandatory audit. Food Log becomes Personal by default; the migration choice for existing entries is still open. Server admins get no automatic personal-data access and cannot grant it. Phase 3 adds Locked and Hidden on top as device-level UI privacy. Call sites do not change.

Shopping visibility (`HOUSEHOLD`, `PRIVATE`, `SELECTED_USERS`) is Phase 1 and is enforced on every shopping read, write, and check-off. The shopping service owns the rule through `ShoppingItemVisibility` (`SHOPPING_VISIBILITY`). The default binding denies every shopping item until that module replaces it. Other modules do not reimplement the join.

Do not add Core v2 sharing screens, audit-log UI, food-log privacy columns, or lock UI in Phase 1. Do not invent a module-local checker.

Food log Phase 1: every household member can read, edit, and delete every household entry. That any-member write is temporary. Core v2 makes Food Log Personal by default on `AuthorizationService`, with explicit sharing and management. The migration choice for existing household-visible entries is still open. Phase 1 does not add privacy columns to `FoodLogEntry`.

### Calling the service

`@RequireModule` stays the HTTP enablement gate (`404` when the module is disabled). The handler then calls `authorizeHandler`, which reads the session user. A missing session is `401`. A household mismatch, a non-member, and an undeclared permission are `403`. A shopping item the caller cannot see is `404`.

```ts
const claim = readClientHouseholdId(body);
await this.authorization.authorizeHandler(request, {
  moduleId: 'recipes',
  permission: 'recipes:read',
  ...(claim.supplied ? { clientHouseholdId: claim.householdId } : {}),
});
```

Pass `clientHouseholdId` only when the client sent one. Omit it when they did not. The session household is the household the check uses.

Commands, widgets, search, event subscribers, jobs, and file downloads call the helpers below. Each one returns the decision. Widgets and search omit rows a denial excludes. A command, subscriber, job, or download that must stop uses `assertAuthorized` and lets `AuthorizationDeniedError` fail the call. `authorizeHandler` is the HTTP form of that assertion.

```ts
const principal = principalFromRequest(request);

const commandDecision = await this.authorization.authorizeCommand(principal, {
  moduleId: command.moduleId,
  permission: command.permission,
});

const widgetDecision = await this.authorization.authorizeWidget(principal, {
  moduleId: widget.moduleId,
  permission: widget.permission,
  resource: { type: 'shopping-item', id: item.id },
});

await this.authorization.authorizeSearch(principal, {
  moduleId: provider.moduleId,
  permission: provider.permission,
});

await this.authorization.authorizeSubscriber(principal, {
  moduleId: 'pantry',
  permission: 'pantry:write',
});

await this.authorization.authorizeJob(principal, {
  moduleId: 'recipes',
  permission: 'recipes:write',
});

await this.authorization.authorizeFileDownload(principal, {
  moduleId: 'recipes',
  permission: 'recipes:read',
  assetId: asset.id,
});
```

`commandDecision` and `widgetDecision` are the same `AuthorizationDecision`. Omit a widget or search row when `allowed` is false. The principal is the server session, or the actor the server stored when that person was signed in.

A widget or search provider that returns shopping rows passes `resource: { type: 'shopping-item', id }` on each row. `authorizeFileDownload` records the asset id for a module permission. Byte access goes through `FileAssetService`, which calls `authorizeFileAccess` and checks the asset scope. An event is not a grant: the subscriber loads current rows through the owner's service and calls `authorizeSubscriber`.

UI may hide an action the service would deny. The server still checks.

## 9. Event contract

| Field           | Required                                                                   |
| --------------- | -------------------------------------------------------------------------- |
| `name`          | dotted, stable, owned by `moduleId`, for example `shopping.item.purchased` |
| `version`       | integer greater than or equal to 1                                         |
| `moduleId`      | producer                                                                   |
| `payloadSchema` | JSON object describing the payload. Identifiers, not a copied record.      |
| `sensitivity`   | `identifiers-only`. Another classification needs a contract change.        |
| `idempotency`   | A key subscribers can store, such as `eventId`.                            |

The API event bus checks a payload against `payloadSchema` and rejects extra fields, missing fields, and values of the wrong type. A schema value is `"string"`, `"number"`, or `"boolean"`, or `{ "type": "string" | "number" | "boolean", "nullable": true }`. Handlers are registered beside the manifest. Startup fails when a declared event has no handler or a registered handler has no matching declaration.

In-process delivery tries a failing handler 3 times. The same idempotency key runs that subscriber's effect once in the API process. Async handlers use the `events` queue in [jobs.md](jobs.md). The job records the principal or a named system identity, the household, the operation, and the idempotency key. The worker calls `AuthorizationService` again when it runs, unless the handler registration names a `systemPolicy`. A denial, including a module disabled for that principal, skips the handler. An event is not a grant and not a command. Subscribers load current rows through the owner's service. If the caller needs a result, it calls a service.

`shopping.item.purchased` version 1 is `SHOPPING_ITEM_PURCHASED_EVENT` in `@vita/contracts`. Shopping declares it in `events.publishes`. The pantry subscriber is issue #36.

Payloads omit food-log notes, symptoms, and private shopping bodies.

### 9.1 `shopping.item.purchased` version 1

Producer: `shopping`. Subscriber: pantry.

Fields: `eventId`, `householdId`, `actorUserId`, `shoppingItemId`, `foodId`, `name`, `quantity`, `unit`, `locationId`, `sourceModule`, `restockRequested`, `expiryDate`.

`restockRequested` is true only when household setting `shopping.restockPantry` is on (default on), the shopper did not skip that item, and the item visibility is `HOUSEHOLD`. A `PRIVATE` or `SELECTED_USERS` purchase still publishes the event, with `restockRequested` false, `name` set to `private-item`, and `foodId`, `locationId`, and `expiryDate` cleared, so the payload and the household pantry never receive the hidden item name. `locationId` is the shopper's `restockLocationId` when one was sent. `expiryDate` is an optional `YYYY-MM-DD` date from check-off. Pantry adds stock in one location when the flag is true, and leaves other locations unchanged. The handler is idempotent on `eventId`. Shopping does not import Pantry. Households can turn the setting off. Unchecking a bought item publishes `shopping.item.unpurchased` version 1 (`eventId`, `householdId`, `actorUserId`, `shoppingItemId`) so pantry reverses that addition. Issue #36. Product rules: [DESIGN.md](../DESIGN.md) section 2.4 and [DATA_MODEL.md](DATA_MODEL.md).

Other cross-module flows (meal plan → shopping generation, recipe cooked → stock deduction) are synchronous calls to the owning service, because the user is waiting on the result. They are not an excuse to write the other table.

## 10. Search contract

A provider is `SearchContract`: `id` (`<moduleId>.<name>`), `moduleId`, `recordType`, `permission`, `fields`, and `aliases`. The provider function is code bound under `id`, not a `module.json` field. `GET /search` ranks the rows it returns.

`search()` returns only rows the caller may open. Do not leak titles, snippets, or counts for hidden rows. Core applies fuzzy match, singular and plural, and ranking. Modules supply aliases and domain fields.

Disabled modules are absent for people they are disabled for. Hidden and locked modules are absent from that user's default search. Aliases are metadata. Shopping Lists can be found as "groceries" without renaming the module.

## 11. Settings contract

Four scopes:

| Scope     | Examples                                        | Who writes                                |
| --------- | ----------------------------------------------- | ----------------------------------------- |
| Instance  | Volume, weight, and length defaults             | Instance admin                            |
| Household | `shopping.restockPantry`                        | Instance admin in Phase 1 (one household) |
| Module    | Per-module unit overrides on `InstanceModule`   | Instance admin                            |
| User      | Theme (`core.theme`), pins, later privacy flags | That user                                 |

Precedence for non-security values starts at the declaration's scope and then walks toward instance, then the declared default: user, then module, then household, then instance. A user setting MUST NOT grant a permission or weaken shopping visibility, and it does not override a setting declared at a less specific scope.

A declaration is `SettingsContract`: `key`, `scope`, `type`, `default`, `description`, and `writePermission`. Keys are `<moduleId>.<name>` or `core.<name>`, for example `shopping.restockPantry`. `type` is `boolean`, `string`, `number`, or `integer`, and `default` must match it. `writePermission` is a permission the same manifest declares. Core declarations use `core:write` and are not a product module.

`shopping.restockPantry` is household scope, default true. An instance admin writes it. `core.theme` is the user appearance setting in [UI.md](UI.md). Writes take the user and active household from the session and call `AuthorizationService`. Instance, household, and module tiers also require an instance admin.

Phase 1 has no per-user unit preference. Do not add one. Unit defaults stay on the unit-system endpoints.

## 12. Persistence contract

The module owns `apps/api/prisma/schema/<moduleId>.prisma`, and only the models [DATA_MODEL.md](DATA_MODEL.md) assigns to it. `PersistenceContract` in `@vita/contracts` names that file. It is not a `module.json` field.

- Shared `Food`, `FileAsset`, and `WorkspaceState` stay in `core.prisma`.
- Recipe rows stay in the recipe service's file and are filtered by `moduleId`.
- Shopping and pantry writes go through those services.
- Migrations are added to `apps/api/prisma/migrations` and applied by Core.
- The ownership lint rejects edits to another file's models.

A module MAY store another module's public id. It MUST NOT add columns to the other module's models.

## 13. Disabled, locked, and hidden

| State                      | Who                                                                                  | Available?                                      | Shown in nav, drawer, switcher, default lists?                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Disabled for the household | Admin. Phase 1 uses `InstanceModule.enabled`                                         | No. Not for anyone in that household            | No                                                                                                                             |
| Disabled for one person    | Later availability control, if added. Household `ADMIN` role scope is still open     | No for that person. Unchanged for everyone else | No for that person                                                                                                             |
| Locked                     | That user. Phase 3. PIN or password. Device-level UI privacy on top of authorization | Only after that user unlocks it this session    | The product may show a locked entry where [UX.md](UX.md) says so. Data stays out of widgets, search, and commands until unlock |
| Hidden                     | That user. Phase 3. Device-level UI privacy on top of authorization                  | Yes, only through the tucked-away private area  | No. Can be combined with Locked. Discreet notifications never name a Hidden module                                             |

Disabled keeps data. Hidden is not a household-wide off switch. Locked is not admin disable. A module that is hidden for one person is still a normal module for everyone else.

Server checks follow section 8. Client hiding is not the check.

## 14. What a compliant module does

Before writing code, read [ARCHITECTURE.md](ARCHITECTURE.md), [DATA_MODEL.md](DATA_MODEL.md), [UX.md](UX.md), [UI.md](UI.md), [COMPONENTS.md](COMPONENTS.md), and the skills under `.cursor/skills/`.

1. Name the domain and the tables it owns. Name the Core services it will call.
2. If a platform service is missing, add it to Core first. Do not stub it inside the module.
3. Add a manifest with `defaultEnabled` and the capability lists. Do not add the module id to Core.
4. Declare permissions and call `AuthorizationService` at every boundary.
5. Register routes, workspace, commands, widgets, search, settings, and events the module actually needs.
6. Put schema changes in the owned `.prisma` file and the Core migration history.
7. Use `@vita/ui`, the stone/sand tokens, and Lucide icons.
8. Test manifest validation, auth, household isolation, and each integration the manifest lists.
9. Confirm the module can be disabled without deleting data or breaking recipes, pantry, meal planning, shopping, or the food log.

A module is compliant when a second module can follow the same steps without a Core special case.
