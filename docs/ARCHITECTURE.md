# Vita Architecture

> **Status:** Foundational proposal for repository review  
> **Audience:** Vita maintainers, Grok Build, and contributors  
> **Purpose:** Define the platform architecture that all Vita modules build upon.  
> **Normative language:** “MUST”, “MUST NOT”, “SHOULD”, and “MAY” describe intended requirements. Treat this document as a proposal until reconciled with the existing codebase and explicitly accepted by the project owner.

## 1. Product and architectural goals

Vita is a self-hosted, modular health and wellness platform: a shared platform on which independently useful applications (modules) operate together. It should feel like one coherent product while allowing modules to be developed, enabled, maintained, and evolved independently.

The architecture MUST:

- Establish reusable platform capabilities before modules implement competing versions.
- Allow a new module to integrate through documented contracts without modifying Vita Core for ordinary module functionality.
- Support cross-module workflows without tightly coupling module internals.
- Enforce identity, tenancy, permissions, and privacy consistently across APIs, commands, widgets, events, search, and background work.
- Support responsive web/PWA experiences, including mobile devices.
- Be maintainable by a small self-hosting-oriented team and deployable using the project's established infrastructure.
- Prefer boring, observable, testable technology over unnecessary distributed-system complexity.

Vita is not required to become a microservice architecture. A modular monolith is a valid and likely preferable starting point unless the existing repository or measured operational needs justify service separation.

## 2. Architectural layers

### 2.1 Vita Core

Vita Core owns shared platform capabilities. Modules consume these capabilities through stable interfaces.

Core responsibilities include:

- Authentication integration and current-user identity.
- Household/tenant context and membership resolution, if supported by the product's tenancy model.
- Authorization and policy evaluation.
- Module discovery, registration, enablement, version compatibility, and lifecycle.
- Application navigation and workspace persistence.
- Command registration, discovery, contextual resolution, and execution routing.
- Widget registration, discovery, configuration, and rendering integration.
- Global search and destination discovery.
- Shared settings and user preferences.
- Event publication and subscription.
- Shared API conventions, validation, error handling, and observability.
- Database connection management, migration orchestration, and shared persistence infrastructure.
- File/asset references and background-job integration where applicable.

Core MUST provide reusable services rather than forcing each module to recreate them. Core SHOULD remain domain-neutral: it provides platform mechanisms, while health-domain rules belong to the relevant module or a clearly defined shared domain package.

### 2.2 Modules

A module is a bounded application area such as Recipes, Pantry, Meal Planning, Shopping Lists, Food Log, or Exercise.

A module owns:

- Its domain model and business rules.
- Its module-specific persistence schema or tables.
- Its routes, screens, and internal navigation.
- Its commands, widgets, search providers, settings, and event handlers.
- Its module-level permissions and capabilities, declared through platform contracts.
- Its tests and migrations, subject to platform migration rules.

A module MUST NOT independently implement global authentication, authorization, app switching, global command discovery, global widget placement, or other platform-wide services.

### 2.3 Shared domain capabilities

Some concepts may be used by multiple modules (for example, ingredients, units of measure, food items, nutrition facts, or meal references). These require deliberate ownership.

Do not create a “shared” table or package merely because two modules currently use similar fields. Before sharing a domain concept, decide:

1. Which module or domain package is its authoritative owner?
2. Which identifiers and stable contracts may other modules reference?
3. Which service/API is responsible for reads and writes?
4. How are permissions and tenancy applied?
5. How will changes be versioned and migrated?

The data model and module contract documents must record these decisions.

## 3. Architectural principles

### 3.1 Contract-first development

Every platform integration point MUST have a documented contract before a module depends on it. Contracts include inputs, outputs, errors, permissions, lifecycle, versioning, and test expectations.

### 3.2 Core owns mechanisms; modules own domain behavior

For example, Core owns command discovery and dispatch. Recipes owns what “Add ingredient to recipe” means and provides its handler.

### 3.3 No speculative duplication

If a platform capability is planned but not implemented, do not quietly create a module-local substitute. Either implement the reusable Core capability first, or explicitly record an approved temporary exception with an owner and removal plan.

### 3.4 Explicit boundaries

Modules SHOULD interact through exported services, APIs, commands, and events rather than reaching into another module's internal tables, components, or implementation details.

### 3.5 Security is cross-cutting

A hidden UI element is not authorization. Every server-side operation MUST independently validate the authenticated principal, tenant/household context, resource access, and action permission.

### 3.6 Incremental implementation

The architecture should support staged delivery. A registry or contract may be implemented before its polished user interface. Modules may register capabilities before the global interface that exposes them is complete, provided the contracts are stable and tested.

## 4. Platform service boundaries

The following services are architectural responsibilities. They may be implemented as packages, modules, services, or database-backed components according to the existing stack.

| Service | Core responsibility | Module integration |
|---|---|---|
| Identity/context | Resolve principal and active household/tenant | Consume trusted request context |
| Authorization | Evaluate actions on resources | Declare permissions; request policy checks |
| Module registry | Discover and manage modules | Provide manifest and lifecycle hooks |
| Navigation/workspaces | Resolve destinations and persist app state | Register routes and serialize workspace state |
| Command registry | Discover and dispatch commands | Register command definitions and handlers |
| Widget registry | Discover/configure widgets | Register widget definitions and data providers |
| Search | Aggregate searchable records and destinations | Register search providers |
| Settings | Store and resolve scoped settings | Declare schemas and defaults |
| Event system | Publish/route versioned domain events | Publish and subscribe through contracts |
| Job system | Run durable asynchronous work | Register jobs with authorization/context rules |
| File service | Store and authorize file references | Request uploads/downloads through platform APIs |
| Observability | Structured logs, metrics, tracing, audit events | Emit consistent diagnostic context |

Do not assume all of these need independent infrastructure. For example, an in-process event dispatcher and a database-backed job queue may be sufficient initially.

## 5. Module lifecycle and registry

Each module MUST provide a manifest containing, at minimum:

- Stable module identifier (immutable once published).
- Display name, description, icon, and version.
- Supported Vita platform/API contract versions.
- Categories and discovery aliases.
- Declared capabilities (routes, commands, widgets, search providers, settings, event handlers).
- Required and optional dependencies, if any.
- Enablement and compatibility metadata.

The registry SHOULD distinguish:

- Installed: module code is present.
- Enabled: administrators have made it available.
- Visible: a particular user can discover/open it.
- Pinned/favorited: user preference.
- Recently used: user activity/history.

These are not interchangeable states. A user's hidden module must not be treated as disabled for everyone.

Module activation MUST validate compatibility and required dependencies. Failure should be visible and diagnosable; it must not silently leave partial registrations.

The initial implementation MAY use build-time registration rather than runtime plugin loading. Do not introduce arbitrary code loading or dynamic plugin execution unless the security and deployment model explicitly supports it.

## 6. Navigation and workspace architecture

Vita has three navigation layers:

1. **Global navigation:** Home, app drawer, app switcher, global search/command palette, notifications, and settings.
2. **Module navigation:** The module's own destinations, tabs, filters, and records.
3. **Contextual actions:** Actions on the current record or selection.

Core owns global navigation and workspace coordination. Modules own their internal route structure and provide a serializable workspace state contract.

A workspace should be restorable after switching modules and, where safe, after refresh or session restoration. State may include current destination, selected record, active tab, filters, sort order, scroll position, and draft/form state.

Sensitive or transient state MUST NOT be persisted in an unsafe location. Unsaved drafts require explicit security, retention, and conflict behavior. Workspace restoration MUST re-check authorization; saved state never grants access.

Initial implementation may support one active workspace per module per user. The contract SHOULD leave room for multiple named or concurrent workspaces later.

See `UX.md`, `MODULES.md`, and `COMPONENTS.md`.

## 7. Commands, widgets, search, and events

### Commands

Core provides a command registry and dispatcher. Modules contribute command metadata and handlers. Command definitions include stable ID, display name, aliases, description, category, owner module, required context, permission requirements, input schema, and execution behavior.

The dispatcher MUST validate authorization and resolve required context. It may execute immediately, request missing context, or explain why an action is unavailable. Search ranking and command execution are separate concerns.

### Widgets

Core provides widget discovery, placement/configuration persistence, and access-aware rendering integration. Modules provide widget definitions and data providers. Widget data MUST be filtered using the same authorization rules as the underlying records.

A widget must not expose data from a hidden, locked, disabled, or unauthorized module merely because the user has placed it on a dashboard. The exact semantics of hidden, locked, and disabled states are defined in `UX.md` and must be enforced server-side where applicable.

### Search

Core aggregates providers for applications, destinations, commands, and domain records. Providers return structured results and must enforce access restrictions before results are exposed. Search indexing must not become a side channel for private records.

Fuzzy matching, aliases, synonyms, and ranking are platform concerns; module-specific searchable fields and domain relevance are module concerns.

### Events

Events enable loose coupling between modules. Each event MUST have a stable name, versioned payload schema, producer identity, and documented delivery semantics.

Events are notifications, not an authorization bypass. A subscriber must re-check access before acting on referenced records. Event handlers should be idempotent where retries are possible. Avoid putting unnecessary personal or sensitive data into event payloads.

## 8. API and integration conventions

All module APIs MUST follow shared conventions for:

- Authentication and active tenant/household context.
- Authorization and resource ownership.
- Input validation and output serialization.
- Pagination, filtering, sorting, and stable identifiers.
- Error shape and status semantics.
- API versioning and compatibility.
- Rate limiting or abuse controls where appropriate.
- Audit logging for sensitive operations.

Prefer typed service interfaces and generated/shared schemas where supported by the existing stack. Do not duplicate validation rules independently in frontend and backend without a shared source of truth or parity tests.

Cross-module operations SHOULD call the owning module's exported service/API. They MUST NOT mutate another module's private storage directly.

## 9. Infrastructure and operations

The foundation must document and standardize:

- Supported runtime and package manager versions.
- Application configuration and environment-variable conventions.
- Secret management; secrets MUST NOT be committed or exposed to the client.
- Database and cache connection lifecycle.
- Migration execution, ordering, rollback/forward-recovery strategy.
- Background jobs, retries, idempotency, and dead-letter/error visibility.
- File storage abstraction and backup expectations.
- Health/readiness checks.
- Structured logs and correlation/request IDs.
- Error reporting and audit events.
- Backup/restore and disaster-recovery expectations.
- Development, test, staging, and production configuration.
- Deployment and upgrade procedure.

The actual technologies and versions MUST be taken from the repository and current deployment, not guessed from this proposal. Preserve established working infrastructure unless a documented reason justifies changing it.

## 10. Security, privacy, and tenancy

Before implementation, establish the authoritative tenancy model: individual account, household, organization, or a combination. Do not assume every record belongs to a single user.

Every resource access should resolve:

- Authenticated principal.
- Active tenant/household context.
- Resource owner or scope.
- Requested action.
- Applicable role, membership, sharing, and module policy.

Authorization MUST be enforced on the server for APIs, jobs, commands, widgets, search, and event handlers. Client-side visibility is presentation only.

The platform SHOULD support auditability for sensitive changes without indiscriminately logging health information. Logs should avoid storing health record contents, credentials, tokens, or unnecessary personal data.

## 11. Versioning and compatibility

Define explicit versions for:

- Vita Core/platform API.
- Module manifests/contracts.
- Event payloads.
- Persisted workspace and widget configuration formats.
- Module database migrations.

A module must declare compatible platform versions. Breaking contract changes require a migration plan and compatibility strategy. Prefer additive changes and deprecation periods.

Persisted client state must be versioned and safely discarded or migrated when incompatible.

## 12. Testing and quality gates

The platform MUST provide reusable test support for:

- Module manifest validation and registration.
- Contract compatibility.
- Authorization and tenant isolation.
- Workspace save/restore.
- Command discovery, context resolution, and dispatch.
- Widget registration, configuration, and data permissions.
- Search provider access filtering.
- Event schema validation, retries, and idempotency.
- Database migrations and backup/restore smoke tests.
- Cross-module workflows.

A module should be testable in isolation with mocked platform interfaces and also in an integration environment with real Core services.

## 13. Implementation phases

Recommended order:

1. Audit the existing repository and deployment; map current architecture and identify conflicts.
2. Decide tenancy, identity, authorization, module boundaries, and data ownership.
3. Specify and implement the module contract and shared platform interfaces.
4. Implement foundational persistence, migrations, API conventions, permissions, and module registry.
5. Implement capability registries for navigation/workspaces, commands, widgets, search, settings, and events.
6. Implement a small reference module that exercises the contracts.
7. Validate a second independently built module using only documentation and skills.
8. Build production modules and user-facing polish incrementally.

A registry or service may exist before its full user interface. Do not require all end-user features to be complete before modules can begin, but do require stable, tested integration contracts.

## 14. Open decisions — do not silently guess

Grok Build must inspect the repository and propose decisions for owner approval on:

- Existing framework, backend/frontend boundaries, and deployment topology.
- Tenant/household model and account roles.
- Authentication/session implementation.
- Database ownership and schema organization.
- Shared domain entities and authoritative owners.
- Whether modules are build-time packages or runtime plugins.
- Event delivery guarantees and job infrastructure.
- File storage abstraction.
- Workspace persistence and draft retention.
- API and contract versioning strategy.
- Existing implementation that should be retained, migrated, or replaced.

## 15. Definition of architectural readiness

The foundation is ready for production module development when:

- A module can register and be enabled without bespoke Core changes.
- A module can declare routes and participate in global navigation.
- Switching away and back restores its workspace according to the agreed contract.
- A module can register a command and Core can discover, authorize, resolve context, and dispatch it.
- A module can register a widget and Core can configure and render it with correct access controls.
- Search can discover module-provided results without leaking inaccessible records.
- Modules can communicate through documented service/event contracts.
- Migrations, settings, permissions, and tests follow common conventions.
- A second reference module can be created without copying or rewriting platform infrastructure.

## 16. Related documents

- `DATA_MODEL.md` — persistence, ownership, relationships, and migrations.
- `MODULES.md` — module manifest and integration contracts.
- `UX.md` — user-facing navigation and behavior.
- `UI.md` — visual system.
- `COMPONENTS.md` — reusable interface components.
