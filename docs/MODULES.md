# Vita Module Contract

> **Status:** Foundational proposal for repository review  
> **Purpose:** Define the standard contract every Vita application must follow.  
> **Primary audience:** Module authors and Grok Build.

## 1. What is a module?

A Vita module is an independently useful application that participates in the shared Vita platform. Examples include Recipes, Pantry, Meal Planning, Shopping Lists, Food Log, and Exercise.

A module owns its domain behavior and interface. Vita Core owns the shared platform services that make modules feel like one product.

The central design test is:

> Can a new module be built using this contract and the documented Core services, without implementing its own global platform infrastructure or requiring bespoke changes to Vita Core?

## 2. Required module properties

Every module MUST have:

- A stable, unique module ID.
- Name, description, icon, and version.
- Declared compatibility with Vita Core/module API versions.
- Categories and search aliases.
- A clear domain boundary and data ownership statement.
- Declared dependencies and capabilities.
- Routes and navigation metadata.
- Permission requirements.
- Tests for its domain logic and platform integrations.

The exact manifest file format and code shape must be aligned with the current repository and chosen framework. Do not invent a second plugin system if the codebase already has a registration mechanism.

## 3. Module manifest

The manifest is the machine-readable declaration of a module. It should describe capabilities, not duplicate implementation logic.

Recommended conceptual fields:

- `id`: immutable identifier, e.g. `recipes`.
- `name`, `description`, `icon`.
- `version`.
- `platformCompatibility`.
- `categories`: one or more discovery categories.
- `aliases`: alternate names and phrases used in search.
- `dependencies`: required or optional modules/platform capabilities.
- `routes`: module destinations and route metadata.
- `permissions`: permissions the module defines or consumes.
- `commands`: commands contributed by the module.
- `widgets`: widgets contributed by the module.
- `searchProviders`: searchable domain types.
- `settings`: module setting schemas.
- `events`: published and consumed event contracts.
- `capabilities`: optional features supported by this module.

This is a conceptual contract, not a prescribed JSON schema. Define the actual typed schema in the repository after auditing the existing stack.

## 4. Registration and lifecycle

Core is responsible for discovering and registering module capabilities.

A module should have a predictable lifecycle, such as:

1. Discover manifest.
2. Validate manifest and platform compatibility.
3. Resolve required dependencies.
4. Register routes and capabilities.
5. Apply or verify migrations through the central migration mechanism.
6. Become available according to administrative and user access settings.
7. Unregister capabilities safely when disabled.
8. Preserve user/domain data unless an explicit data-removal workflow is approved.

Registration must be deterministic and idempotent. A partially failed registration must not leave ghost commands, routes, or widgets.

Distinguish installed, enabled, visible, pinned, and recently used states. See `UX.md`.

## 5. Module isolation and dependencies

Modules MUST NOT import another module's private implementation or directly mutate its private tables.

Permitted integration patterns include:

- Public service/API contracts.
- Stable domain identifiers and read models explicitly exported by the owner.
- Commands exposed for user-initiated workflows.
- Versioned events for asynchronous reactions.
- Shared domain packages with an explicitly assigned owner.

Dependencies should be minimized. If a module can operate without another module, declare that relationship as optional.

For example, Recipes should remain useful if Pantry is disabled. It may offer a “check pantry” integration when Pantry is available, but recipe creation and editing should not depend on Pantry.

## 6. Routes and navigation

Each module owns its internal route hierarchy and screen behavior. It registers destinations with Core so that global navigation, search, breadcrumbs where applicable, and deep links can discover them.

A route declaration should identify:

- Stable destination ID.
- Path or route key according to the framework.
- Display label and optional aliases.
- Required permissions.
- Whether it can be opened directly.
- Optional parent/group metadata.
- Workspace serialization/restoration behavior.

Opening a deep link or restoring a workspace MUST re-check authorization. Routes should not expose internal implementation details as public contracts.

## 7. Workspace contract

Modules must support workspace save/restore through a Core-defined interface.

A module declares how to:

- Serialize its restorable navigation state.
- Validate and restore that state.
- Handle outdated workspace versions.
- Discard invalid or unauthorized state safely.
- Preserve drafts where supported.
- Report whether there are unsaved changes.

Workspace data may include route, selected entity, active tab, filters, sorting, and other safe UI state. Do not store credentials, access tokens, or sensitive health content in client-readable workspace payloads.

The first release may support one workspace per module per user. Avoid designing the contract in a way that prevents multiple workspaces later.

## 8. Command contract

Modules may contribute commands to the global command system.

Each command should define:

- Stable command ID.
- Display name and concise description.
- Aliases/synonyms.
- Owning module and category.
- Availability contexts (global, module, route, selected record).
- Required context and input schema.
- Permission requirements.
- Handler.
- Context-resolution policy.
- Optional alternative/fallback commands.
- Confirmation requirements for consequential actions.

Context behavior should follow three policies:

1. **Automatic resolution:** Execute when the required context is unambiguous and safe.
2. **Prompt for missing context:** Ask the user to select or provide the missing object/input.
3. **Unavailable with explanation:** Disable or reject when prerequisites or permissions are not met.

Example: “Add ingredient” while editing a recipe can act on the current recipe. From the Recipes list, it may ask the user to choose a recipe. In Pantry, it should not silently add an ingredient to a recipe; it may offer “Add pantry item” as a distinct alternative.

Search matching and execution are separate. A fuzzy match must never execute an ambiguous destructive command automatically.

## 9. Widget contract

Modules may contribute dashboard widgets.

A widget definition should specify:

- Stable widget ID and owning module.
- Name, description, and icon.
- Supported sizes/aspect ratios or layout constraints.
- Configuration schema and defaults.
- Required permissions and data scopes.
- Data provider/query contract.
- Loading, empty, error, and restricted states.
- Refresh/update strategy.
- Version for persisted configuration.

Widgets MUST use authorized data providers. They MUST NOT query another module's private tables. They must respect hidden/locked/disabled module semantics and record-level permissions.

A widget may combine data from multiple modules only through approved integration services and with authorization checks for every source.

## 10. Search provider contract

Modules may contribute searchable records and destinations. A provider should define:

- Record type and stable identifier.
- Display title and summary.
- Searchable fields and aliases.
- Destination/deep-link resolver.
- Ranking hints.
- Access-check strategy.
- Result type and optional icon metadata.

Providers MUST filter inaccessible records before results are returned. Do not leak private titles, snippets, counts, or existence through search suggestions.

## 11. Settings contract

Modules can declare settings with:

- Stable key.
- Type and validation rules.
- Default value.
- Scope (platform, household, user, or module-specific).
- Visibility and edit permission.
- Description/help text.
- Migration behavior when the setting changes.

Core owns storage, scope resolution, defaults, and common settings UI primitives. Modules own the meaning and validation of their domain settings.

## 12. Event contract

Modules may publish and consume versioned events.

An event definition includes:

- Stable event name and version.
- Producer module.
- Payload schema.
- Data classification/sensitivity.
- Delivery and retry semantics.
- Idempotency key or deduplication strategy where needed.
- Subscriber expectations and failure behavior.

Events should generally carry identifiers and minimal metadata, not entire sensitive records. Consumers fetch current data through authorized owner services.

Events are not commands: publishing an event does not imply another module must perform an action. Use an explicit command/service call when a caller needs a result or guaranteed action.

## 13. Cross-module workflows

Cross-module workflows should be composed through platform contracts, not direct access to internals.

Example nutrition workflow:

- A recipe can be added to a meal plan.
- A planned meal can request a pantry availability check.
- Missing ingredients can be sent to a selected shopping list.
- A completed meal can be logged in Food Log.
- A shopping purchase may update Pantry if the user confirms the relevant workflow.

Each step must preserve ownership and permission checks. Workflows should handle missing/disabled modules gracefully and should not assume all modules are installed.

## 14. Permissions

A module declares its permissions and asks Core to evaluate them. It must not implement a competing role system.

Permission checks are required at every boundary: UI action, API, command dispatch, widget data provider, search provider, event consumer, job, export, and file access.

The module may hide unavailable actions in the interface, but the server must enforce the same policy.

## 15. Testing requirements

Every module MUST include:

- Manifest validation tests.
- Domain/business logic tests.
- API validation and authorization tests.
- Tenant/owner isolation tests.
- Migration tests.
- Route and workspace restoration tests.
- Command registration/context/permission tests, where applicable.
- Widget configuration/data-permission tests, where applicable.
- Search result access tests, where applicable.
- Event schema and handler tests, where applicable.
- Cross-module integration tests for declared integrations.

## 16. Module authoring checklist

Before starting a module:

1. Read `ARCHITECTURE.md`, `DATA_MODEL.md`, `UX.md`, `UI.md`, and `COMPONENTS.md`.
2. Read the Vita module-development and relevant integration skills.
3. Inspect existing modules for approved patterns; do not copy obsolete patterns.
4. Identify the module's bounded domain and data ownership.
5. Identify existing Core services and contracts to use.
6. List required platform gaps. Do not work around them locally.
7. Define manifest, permissions, routes, schema, commands, widgets, search, and events as needed.
8. Implement domain behavior and UI using shared services/components.
9. Add contract and security tests.
10. Verify the module can be disabled without deleting its data or breaking unrelated modules.

## 17. Definition of a compliant module

A module is compliant when it registers through the standard mechanism, uses shared identity and authorization, owns only its domain data, participates in applicable platform capabilities, handles unavailable integrations gracefully, and passes the platform contract test suite.
