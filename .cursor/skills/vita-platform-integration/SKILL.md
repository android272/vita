---
name: vita-platform-integration
description: >-
  Integrate a Vita module with Core registries, events, search, settings, and
  shared services without bespoke Core edits. Use when wiring cross-module
  flows, FileAsset, events, search, or settings, or when deciding whether a
  capability belongs in Core.
---

# Vita platform integration

Read [docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md), [docs/MODULES.md](../../../docs/MODULES.md), and [docs/DATA_MODEL.md](../../../docs/DATA_MODEL.md).

Follow the platform-first rule in [AGENTS.md](../../../AGENTS.md):

> Do not implement module-specific infrastructure when an equivalent Vita Core capability is intended to exist. Before implementing any module functionality, identify the Vita Core services and contracts it should use. If a required capability does not exist, determine whether it belongs in Vita Core or the module itself. Platform-level capabilities must be implemented as reusable infrastructure before modules depend on them. Do not create temporary, module-specific implementations of platform services that will require migration later. Do not bypass established contracts for convenience. All modules must remain compatible with the shared platform architecture.

## Where work goes

| Need                                  | Use                                                                 |
| ------------------------------------- | ------------------------------------------------------------------- |
| Identity, household, sessions         | Existing auth. Do not add a second login.                           |
| Allow or deny an action               | `AuthorizationService`                                              |
| Enablement                            | Manifest `defaultEnabled` and `InstanceModule`. Not a Core id list. |
| Open tabs, filters, selection, scroll | `WorkspaceState`                                                    |
| Unsaved non-sensitive text            | `sessionStorage` only                                               |
| Photos and uploads                    | Core `FileAsset` (#25)                                              |
| Shared foods                          | Catalog service                                                     |
| Stock and locations                   | Pantry service, including `parentId`                                |
| Recipes for any future book           | Recipe service with `moduleId`                                      |
| List items                            | Shopping service with `sourceModule` and visibility                 |
| Bought item restocks pantry           | Event `shopping.item.purchased` version 1                           |
| Something the user waits on           | Owning service, not an event                                        |
| Background work                       | BullMQ via the Core job runner, re-check auth at run time           |
| Units                                 | `@vita/units` and the instance/module settings already shipped      |

If the Core service does not exist yet, implement that service before the module feature. Kitchen UI issues #20, #28–#39, and #74 wait until Waves 0–4. Nutrition backend issues #21–#24 and #52 may start after Wave 1 (the contracts package).

## Registration checklist

1. Extend the manifest lists. Do not register by editing a Core switch.
2. Handlers are exported by id. Mismatch fails startup.
3. Search providers drop forbidden rows before return.
4. Settings declare scope: instance, household, module, or user. User values do not override security policy.
5. Events carry ids and a version. Subscribers refetch through the owner service.
6. `shopping.restockPantry` is household scope, default true. Pantry adds one location of stock only when `restockRequested` is true.

## Anti-patterns

- `CORE_KITCHEN_MODULE_IDS` or a new hardcoded module list.
- Shopping importing Pantry.
- A module-local file uploader, search index, or settings table.
- `localStorage` for drafts or workspace.
- An event payload that contains a private note or symptom.
- A temporary helper that bypasses the contract "until Core exists".
