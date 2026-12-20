# Vita Data Model and Persistence

> **Status:** Foundational proposal for repository review  
> **Purpose:** Establish data ownership, persistence boundaries, tenancy, relationships, migrations, and access rules before modules create incompatible schemas.  
> **Important:** This is a design contract, not a claim about the current database. Audit the existing schema and deployment before changing anything.

## 1. Goals

The data architecture MUST support:

- Multiple independent modules sharing a coherent platform.
- Clear ownership of every record and schema.
- Secure user and household/tenant data isolation.
- Cross-module references without uncontrolled table coupling.
- Reliable migrations and upgrades.
- Consistent audit, archival, and deletion behavior.
- Widgets, search, commands, events, and background jobs that respect record permissions.

Do not redesign or delete existing data until the current schema, deployment, and backup state have been inspected and the project owner has approved a migration plan.

## 2. First decision: tenancy and ownership

Before building domain modules, determine the product's authoritative tenancy model. Candidate scopes may include:

- **Platform/system:** global reference data maintained by Vita.
- **Household/tenant:** data shared by members of a household.
- **User:** private data owned by one user.
- **Shared resource:** data explicitly shared with another user or household under a defined policy.

Do not assume all health data is household-shared. A household membership must not automatically grant access to every member's private health records.

Every persisted domain record SHOULD have an explicit ownership/scope model. Avoid inferring ownership from whichever user happened to create the record.

A proposed common context may include a stable tenant/household ID and an owner/user ID, but exact columns and constraints must follow the approved tenancy model.

## 3. Identity and shared platform entities

The platform may require shared concepts such as:

- User/account.
- Household or tenant.
- Membership.
- Role or permission assignment.
- Module installation/enablement state.
- User module preferences (favorites, hidden modules, recent use).
- User settings and household settings.
- Dashboard definitions and widget placements.
- Application workspace state.
- Command and widget configuration, where persisted.
- Audit events and background-job metadata.

First inspect the existing schema and authentication model. Reuse existing authoritative entities where appropriate; do not create parallel user or household tables.

Platform records and domain records should have distinct ownership and lifecycle rules.

## 4. Module-owned persistence

Each module owns its domain data and migrations. Examples:

- Recipes owns recipe definitions, instructions, ingredient lines, and recipe-specific metadata.
- Pantry owns pantry inventory and storage/location information.
- Meal Planning owns meal-plan schedules and planned-meal references.
- Shopping Lists owns lists and list entries.
- Food Log owns logged consumption records.
- Exercise owns workout plans, exercise sessions, and related records.

These are examples, not a final schema. The repository audit must identify existing structures and decide where concepts such as ingredients, foods, units, and nutrition data belong.

A module MUST NOT directly write to another module's private tables. It may store stable foreign references to another module's public identifiers where the contract permits it. Reads and writes across module boundaries should go through the owning module's exported service/API or a specifically approved shared-domain interface.

## 5. Shared domain entities

Potentially shared concepts need explicit ownership decisions. Examples include:

- Ingredient or food item.
- Unit of measure and conversion.
- Nutrition facts.
- Recipe reference.
- Meal or serving.
- Exercise definition.
- File or image asset.

For each shared concept, document:

1. Canonical owner.
2. Stable identifier format.
3. Public fields and service/API.
4. Mutability and lifecycle.
5. Tenant/owner scope.
6. Authorization policy.
7. Deletion and archival behavior.
8. Versioning and migration responsibility.

Avoid copying the same mutable entity into several modules. Where a snapshot is necessary (for example, preserving the ingredient names and quantities used in a historical food log), document that it is an intentional historical snapshot, not a second authoritative record.

## 6. Identifiers and relationships

Use stable identifiers that are not derived from display names or user-editable text. Choose the identifier strategy based on the existing stack and database conventions.

Relationships MUST specify:

- Owning side and lifecycle.
- Whether deletion cascades, is restricted, or leaves a tombstone/reference.
- Whether the relationship may cross tenant boundaries.
- Whether it is optional or required.
- How authorization is checked on traversal.

Cross-module references must not grant access. A Meal Plan containing a Recipe ID does not automatically make that recipe readable to every viewer of the meal plan.

## 7. Authorization and row-level isolation

Authorization is enforced by the backend. The data access layer SHOULD make tenant and ownership constraints difficult to omit.

For every query or mutation:

- Resolve the authenticated user and active tenant/household from trusted server context.
- Verify membership and action permission.
- Constrain queries to permitted ownership/scope.
- Validate access to referenced records.
- Avoid trusting client-supplied owner or tenant IDs.
- Apply the same rules to exports, search indexing, widgets, jobs, and event consumers.

If the database supports row-level security and the project chooses to use it, document how application context is safely set and reset per transaction/connection. Database-level policies complement, rather than replace, application authorization.

Tests MUST include cross-user and cross-household access attempts.

## 8. Migrations and schema ownership

Each module owns its schema changes, but Vita Core owns migration orchestration and platform-wide migration conventions.

Migrations MUST:

- Be version-controlled and deterministic.
- Have stable ordering and clear ownership.
- Be safe to run in the deployment process.
- Avoid destructive operations without an explicit approved migration plan.
- Include forward-recovery guidance for production failures.
- Be tested against representative existing data.
- Preserve referential integrity and tenant isolation.

Prefer expand-and-contract migrations for changes that span application versions: add compatible structures, deploy code that can use them, migrate data, then remove obsolete structures in a later release.

Do not let every module independently run migrations at arbitrary application startup without a coordinated locking and failure strategy.

Document how a module is enabled when its migration has not yet run, and how disabling a module affects its data. Disabling a module MUST NOT silently delete its records.

## 9. Deletion, archival, and retention

Define platform-wide policies for:

- User deletion and account closure.
- Household deletion and member departure.
- Module disablement or uninstall.
- Record soft deletion and restoration.
- Historical records and immutable snapshots.
- Export and portability.
- Retention and permanent purge.
- References to deleted records.

A disabled module should normally retain its data. Uninstalling code and deleting user data are separate operations and must require explicit, informed authorization.

Health-related records may have special retention and privacy expectations. Avoid inventing one universal retention period; establish product policy and make it configurable where appropriate.

## 10. Settings and user experience state

Persisted settings should have explicit scope:

- Platform default.
- Household/tenant setting.
- Individual user preference.
- Module-specific setting.
- Per-widget or per-dashboard configuration.

Define precedence and validation. User preferences should not be allowed to override security policy.

Workspace state and dashboard layout are user experience data, not domain health records. Keep them logically separate from clinical/wellness records and apply suitable retention and privacy behavior.

Persisted configuration formats MUST be versioned so modules can evolve without corrupting saved widgets or workspace state.

## 11. Events, jobs, and derived data

Events should carry stable identifiers and minimal necessary payloads. Subscribers retrieve current data through authorized services rather than trusting stale or overbroad event payloads.

Background jobs MUST record sufficient context to execute safely:

- Initiating principal or approved system identity.
- Tenant/household scope.
- Operation and target references.
- Idempotency/retry information.
- Authorization strategy at execution time.

Do not assume that permission at enqueue time is still valid at execution time. Define whether the job rechecks permissions, runs as a system process under a narrowly scoped policy, or is cancelled when access changes.

Search indexes, widget caches, summaries, and other derived data must have deletion and permission invalidation behavior. A stale cache must not continue exposing data after access is revoked.

## 12. Files and binary assets

Do not store arbitrary file bytes in domain tables unless the existing architecture has a specific reason. Prefer a platform file/asset abstraction with:

- Stable asset IDs.
- Storage-provider abstraction.
- Owner/tenant scope.
- MIME type, size, checksum, and metadata.
- Access-controlled upload and download.
- Retention and deletion behavior.
- Backup and restore expectations.

A URL or opaque asset ID must not itself be treated as authorization.

## 13. Indexing and performance

Add indexes based on actual query patterns and tenant filters. Common candidates include ownership/scope identifiers, foreign references, timestamps, status fields, and search fields.

Avoid premature denormalization. If derived summaries or caches are introduced, document their source of truth, update mechanism, staleness tolerance, and permission invalidation behavior.

## 14. Backup, restore, and data portability

Document:

- Database backup schedule and retention.
- File/asset backup consistency.
- Encryption and access to backups.
- Restore procedure and verification.
- Migration compatibility during restore.
- Export format and user data portability.
- Recovery objectives appropriate to the project's self-hosted deployment model.

A backup is not validated until a restore has been tested.

## 15. Open decisions for repository audit

Grok Build must inspect and report:

- Current database engine, ORM, schema, and migration system.
- Existing user/account and household/tenant structures.
- Current ownership columns and authorization behavior.
- Existing shared entities and duplicated concepts.
- Existing module table boundaries.
- Existing file storage and background-job infrastructure.
- Existing backup/restore procedures.
- Destructive or risky migration history.

Do not silently select a tenancy model, introduce new shared entities, or rewrite the database. Present options and trade-offs for owner approval.

## 16. Definition of data-model readiness

The data foundation is ready when:

- Every record type has documented ownership and scope.
- Module schema ownership is explicit.
- Cross-module references use stable identifiers and authorized interfaces.
- Migrations are coordinated, tested, and recoverable.
- Disabled modules retain data.
- Search, widgets, jobs, events, and caches respect authorization and deletion.
- Cross-tenant isolation is covered by automated tests.
- Backup and restore are documented and tested.
