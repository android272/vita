# `@vita/contracts`

Typed Vita Core contracts for the nine module systems in [docs/MODULES.md](../../docs/MODULES.md) sections 3–12.

| Contract    | Section | Type                                         |
| ----------- | ------- | -------------------------------------------- |
| Application | 3       | `ApplicationContract` (`ModuleManifest`)     |
| Workspace   | 5       | `WorkspaceContract`                          |
| Command     | 6       | `CommandContract`                            |
| Widget      | 7       | `WidgetContract`                             |
| Permission  | 8       | `PermissionContract`, `AuthorizationRequest` |
| Event       | 9       | `EventContract`                              |
| Search      | 10      | `SearchContract`                             |
| Settings    | 11      | `SettingsContract`                           |
| Persistence | 12      | `PersistenceContract`                        |

This package is the manifest schema and those types. It does not discover modules, store enablement, or run commands, widgets, search, settings, or authorization. `AuthorizationService` and the event bus live in the API. The other registries are later waves.

`SHOPPING_ITEM_PURCHASED_EVENT` is `shopping.item.purchased` version 1 ([MODULES.md](../../docs/MODULES.md) section 9.1). The pantry subscriber is not part of this package.

`parseModuleManifest` reads one `module.json` object. It is the same manifest as before, with v2 fields added. A v1 manifest that only has `id`, `name`, `description`, `version`, and `permissions` still loads. Omitted fields use these defaults:

| Field                                                          | Default                                 |
| -------------------------------------------------------------- | --------------------------------------- |
| `platformVersion`                                              | `"1"`                                   |
| `icon`                                                         | `"box"`                                 |
| `defaultEnabled`                                               | `false`                                 |
| `categories`, `aliases`, `permissions`                         | `[]`                                    |
| `routes`, `commands`, `widgets`, `searchProviders`, `settings` | `[]`                                    |
| `events`                                                       | `{ "publishes": [], "subscribes": [] }` |

Unknown fields, invalid ids, and any `platformVersion` other than `"1"` throw `ModuleManifestParseError`. The API turns that into `InvalidModuleManifestError` and stops startup.

`defaultEnabled` is the initial bit for a new `InstanceModule` row. Kitchen manifests set `true`. Optional modules set `false`. A row that already exists is left alone. Core does not keep a list of module ids.
