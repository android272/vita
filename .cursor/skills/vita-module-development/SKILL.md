---
name: vita-module-development
description: >-
  Add or change a Vita module using the nine platform contracts and declarative
  registration. Use when creating a module, editing module.json, routes, or
  lifecycle, or when a change would special-case a module id inside Vita Core.
---

# Vita module development

Read [docs/MODULES.md](../../../docs/MODULES.md), [docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md), and the platform-first rule in [AGENTS.md](../../../AGENTS.md) before editing.

A module integrates with nine systems: Application, Workspace, Command, Widget, Permission, Event, Search, Settings, and Persistence. Empty lists are valid. A private copy of a Core service is not.

## Checklist

1. Pick a lowercase kebab-case `id`. The folder name matches it.
2. Put `module.json` in `apps/api/modules/<id>/` or `packages/<id>/`. Include `defaultEnabled` once the parser accepts it. Do not edit `CORE_KITCHEN_MODULE_IDS`.
3. Declare permissions (`module:read`, `module:write`, or `camera`). Call `AuthorizationService` at every boundary. Phase 1 policy is open for household members, plus shopping visibility. Do not skip the call.
4. Gate HTTP with `@RequireModule('<id>')`. Disabled stays `404`, not `403`.
5. Register only the routes, commands, widgets, search providers, settings, and events this module needs, under ids the manifest lists.
6. Keep domain writes in this module's services. Call catalog, recipe, pantry, shopping, and `FileAsset` services for shared rows.
7. Add tests for the manifest, enablement, and each declared integration.
8. Confirm disable keeps data and does not break other modules.

## Shipped today

Manifest fields that parse today are `id`, `name`, `description`, `version`, and `permissions`. Unknown fields fail startup. `CORE_KITCHEN_MODULE_IDS` still decides the initial enabled bit. New platform work removes that constant in favor of `defaultEnabled`. Until that lands, do not add another hardcoded id list.

## Anti-patterns

- Editing Core to whitelist a module id.
- Importing another module's controller, service, or repository.
- A module-local auth check, upload stack, command palette, or workspace store.
- Treating Disabled, Locked, and Hidden as one flag.
- Writing `localStorage` for drafts.
- Calling USDA or any nutrition API at runtime.
- Creating `/apps/mobile` or requiring SuperTokens.
