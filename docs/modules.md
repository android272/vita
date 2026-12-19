# Modules

Every feature is a module that can be enabled or disabled for the whole instance. Modules register with the API and reach shared data only through the service and repository layer. They do not call each other.

This is the Phase 1 registry. It is not a plugin loader. External packages loaded at runtime are Phase 5.

## Manifest

A module manifest is the `ModuleManifest` type in `packages/types`:

| Field         | Required | Meaning                                                                             |
| ------------- | -------- | ----------------------------------------------------------------------------------- |
| `id`          | yes      | Stable id used in URLs and in `InstanceModule.moduleId`. Lowercase kebab-case.      |
| `name`        | yes      | Name shown to people.                                                               |
| `description` | yes      | What the module is for.                                                             |
| `version`     | yes      | `major.minor.patch`.                                                                |
| `permissions` | no       | Capabilities the module will need. Phase 1 stores the list and does not enforce it. |

Permission strings are lowercase. `food_log:read` and `camera` are both valid. A permission may appear once. Unknown manifest fields are rejected so a typo is not dropped.

Enabled state is not part of the manifest. It is stored per instance.

## Catalog

The registry loads manifests from the monorepo at startup.

1. `apps/api/modules/<id>/module.json` for modules that ship with the API.
2. `packages/<id>/module.json` for a workspace package that opts in.

The folder name and the manifest `id` must match. A package without `module.json` is a shared library, not a feature module, and is skipped. A `module.json` that exists but is invalid stops startup. The same id from both places stops startup.

Core kitchen modules are `recipes`, `pantry`, `meal-planning`, `shopping`, and `food-log`. On a new instance they start enabled. Any other module, including `sample`, starts disabled. A row that already exists is left alone when the API starts, so a restart does not turn a module back on.

`sample` is a reference module. `GET /sample` shows the enablement gate. It is not a kitchen feature.

## How to add a module

1. Add `apps/api/modules/<id>/module.json`, or `packages/<id>/module.json` if the module lives in its own workspace package.

```json
{
  "id": "notes",
  "name": "Notes",
  "description": "Household notes kept with the kitchen.",
  "version": "0.1.0",
  "permissions": ["notes:read", "notes:write"]
}
```

2. Add a Nest controller for the module's routes. Mark the controller or each handler with `@RequireModule('<id>')` from `apps/api/src/registry/require-module.ts`.

```typescript
@Controller('notes')
@RequireModule('notes')
export class NotesController {
  @Get()
  list(): { moduleId: 'notes' } {
    return { moduleId: 'notes' };
  }
}
```

3. Register that controller on a Nest module imported by `AppModule`. The registry installs one global guard. Routes with `@RequireModule` are checked. Routes without it, including `GET /`, `GET /health`, and `GET /modules`, stay available.

4. Read and write data through a repository. Shared entities use `apps/api/src/repository/`. A module may own a repository for tables it adds. That repository may call a shared repository. It does not import another feature module's service or controller.

5. Restart the API so it reads the new `module.json`. Enabling or disabling a module that is already registered does not need a restart.

A module that is not one of the five core kitchen ids starts disabled until an admin enables it.

## Enable and disable

`GET /modules` returns every registered module, including disabled ones, sorted by id:

```json
{
  "id": "recipes",
  "name": "Recipes",
  "description": "Create, edit, and search recipes, including ingredients and nutrition from foods stored in Vita.",
  "version": "0.1.0",
  "permissions": ["recipes:read", "recipes:write"],
  "enabled": true
}
```

`permissions` is always an array. It is empty when the manifest omits the field.

`PATCH /modules/:id` changes one module. The body is `{ "enabled": true }` or `{ "enabled": false }`. Anything else is `400`. An id that is not registered is `404` with `Module <id> is not registered.` An id that is not lowercase kebab-case is `400`.

The route requires a signed-in instance admin. `User.role` is the instance role, `ADMIN` or `MEMBER`. `HouseholdMember.role` is the role in the active household and does not control this route. `AdminGuard` in `apps/api/src/registry/admin.guard.ts` reads the user attached by the session guard. A request with no session is `401` with `Authentication is required.` A signed-in instance member is `403` with `Admin role is required.` An instance admin is allowed, including when their household role is `MEMBER`. A household admin who is an instance member is rejected. The same guard is used for user management. Do not add a second auth check beside this guard on the module route. Login, setup, and the session cookie are documented in [auth.md](auth.md).

If the database cannot be read, module routes and `GET /modules` return `503` with `Module registry could not read enabled state: ...`. The API stays up so `GET /health` can still report the outage. The error redacts `postgresql://` and `redis://` URLs. A missing enabled row is the same `503`. The registry does not guess the default once startup has finished.

## Unit system

Volume, weight, and length each have an instance default. The values are `IMPERIAL` and `METRIC`, the same `UnitSystem` as `@vita/units`. Weight is mass. There is no per-user preference. First-run setup writes `volumeUnitSystem`, `weightUnitSystem`, and `lengthUnitSystem` from the browser locale, from an explicit `unitSystem` preset, or from per-dimension fields. See [auth.md](auth.md).

`unitSystem` stays as the preset. Setting it updates all three dimensions. When the three agree, the stored `unitSystem` key is that system. When they differ, the key matches volume so older callers still receive `IMPERIAL` or `METRIC`. `defaults` in the API response is authoritative. A missing dimension key falls back to `unitSystem`, then to `METRIC`. A stored value that is not `IMPERIAL` or `METRIC` is `500` with `Instance setting <key> must be IMPERIAL or METRIC.`

A module override lives on `InstanceModule.volumeUnitSystem`, `weightUnitSystem`, and `lengthUnitSystem`. Null inherits the instance default for that dimension. `unitSystem` on the module is set only when those three overrides are the same value, and is null when they differ or are all unset. `resolveUnitSystem` in `@vita/units` still resolves one system. `resolveUnitSystemForDimension` and `resolveUnitSystems` apply a recipe or item override, then that module's override, then the instance default for the dimension. `UnitSystemService.resolveDimension` is the API wrapper. `resolve` reports volume's effective system when the household uses more than one.

`GET /settings/unit-system` requires a signed-in member. It returns the instance defaults and every registered module:

```json
{
  "instanceDefault": "IMPERIAL",
  "defaults": {
    "volume": "IMPERIAL",
    "weight": "METRIC",
    "length": "IMPERIAL"
  },
  "modules": [
    {
      "id": "recipes",
      "override": null,
      "effective": "METRIC",
      "overrides": { "volume": "METRIC", "weight": null, "length": null },
      "effectiveSystems": {
        "volume": "METRIC",
        "weight": "METRIC",
        "length": "IMPERIAL"
      }
    }
  ]
}
```

`instanceDefault`, `override`, and `effective` are the single-system fields. `instanceDefault` and `effective` follow volume when the dimensions differ. `override` is null unless volume, weight, and length overrides are the same non-null system.

`PATCH /settings/unit-system` requires an instance admin. `{ "unitSystem": "IMPERIAL" }` sets all three. `{ "weightUnitSystem": "METRIC" }` changes one and leaves the others. `unitDefaults` accepts `{ "volume", "weight", "length" }`. A preset is applied first, then a named dimension replaces it, so `{ "unitSystem": "IMPERIAL", "weightUnitSystem": "METRIC" }` is imperial volume and length with metric weight. `null`, `imperial`, and any other value are `400` with `Unit system must be IMPERIAL or METRIC.` An unknown field is `400`.

`GET /settings/unit-system/modules/:id` requires a signed-in member. `PATCH /settings/unit-system/modules/:id` requires an instance admin. `{ "unitSystem": "IMPERIAL" }` sets every dimension override. `{ "unitSystem": null }` clears every override. `{ "weightUnitSystem": null }` clears one. The response adds `defaults`, `overrides`, and `effectiveSystems` to the single-system fields:

```json
{
  "id": "recipes",
  "override": null,
  "instanceDefault": "IMPERIAL",
  "effective": "METRIC",
  "defaults": {
    "volume": "IMPERIAL",
    "weight": "METRIC",
    "length": "IMPERIAL"
  },
  "overrides": { "volume": "METRIC", "weight": null, "length": null },
  "effectiveSystems": {
    "volume": "METRIC",
    "weight": "METRIC",
    "length": "IMPERIAL"
  }
}
```

An unknown module id is `404` with `Module <id> is not registered.` An id that is not lowercase kebab-case is `400`. A signed-out request is `401` with `Authentication is required.` A signed-in instance member who is not an admin is `403` with `Admin role is required.` on either patch. The same `AdminGuard` as module enablement is used. Household role does not grant it.

## Routes for a disabled module

A route marked with `@RequireModule` returns `404` when that module is disabled or not registered. The message is `Module <id> is disabled.` or `Module <id> is not registered.` Enabling the module makes the route available again.

`404` is used so a module that is off is not presented as a permission failure. `403` stays for the admin check.

## Service and repository layer

Modules communicate through the shared database and the service layer. They do not call each other.

Kitchen modules feed each other that way. Checking off a shopping item as bought adds it to the pantry by default. The shopping code calls the shared pantry repository, or a shared kitchen service that uses that repository. It does not import the pantry module. Generating a shopping list can read the pantry through that same shared layer. Cooking a recipe can consume pantry items and create a food log entry the same way.

There is no private copy of those facts inside a module. Phase 1 does not enforce the rule with a linter. New code follows it anyway. Permission checks inside the service layer start in Phase 2. Until then the service layer does not deny a read or write because of a manifest permission.

## Permissions

Declarations live on the manifest and are returned by `GET /modules`. They are not copied into `InstanceModule` and they are not checked on routes. Turning a module on does not grant or deny each permission. That screen and the enforcement are Phase 2. Do not add them here.

## Stored state

`InstanceModule` is the enablement table. The primary key is a UUID from `gen_random_uuid()`. `moduleId` is unique and matches the manifest id. `enabled` is the flag. `volumeUnitSystem`, `weightUnitSystem`, and `lengthUnitSystem` are the module's overrides: `IMPERIAL`, `METRIC`, or null to inherit that dimension's instance default. `unitSystem` matches those three when they agree, and is null otherwise. `createdAt` and `updatedAt` are `timestamptz`.

The table has no `deletedAt`. Turning a module off is not a delete. The row stays so the choice survives a restart. Column conventions are in [data-conventions.md](data-conventions.md).

A row whose `moduleId` is no longer in the catalog is ignored and logged. It is not deleted. Removing a module from the catalog does not erase the last choice.

## Web navigation

The web shell reads `GET /modules` through the hand-written client in `packages/core` (`createApiClient`). The API does not publish an OpenAPI document, so the client is maintained against the JSON shape above.

Navigation lists modules whose `enabled` flag is true, in the order `GET /modules` returns them. A module that is turned off is left out of the sidebar and the phone tab bar. Home stays. Opening a turned-off module by URL shows that it is off. An id that is not registered shows that no module has that id.

The browser calls `NEXT_PUBLIC_API_URL`. The server reads that variable when it renders the shell, and the page passes the URL to the client. `WEB_ORIGIN` is the origin the API sends in `Access-Control-Allow-Origin`. It must be the origin of the web app, including the port. Requests with no `Origin` header, such as curl, are unchanged.

Instance admins turn modules on and off from Settings, on the Modules tab. That page calls `PATCH /modules/:id` through `createApiClient`. The shell replaces that module in the list it already loaded, so the sidebar and the phone tab bar update with the response. A member does not see Settings. The client method is `setModuleEnabled`.
