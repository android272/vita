# Permissions and Centralized Authorization

## 1. Purpose

Vita uses a centralized authorization system so that all modules enforce
access consistently. Modules define their own capabilities and
domain-specific policies; Core evaluates and enforces them.

The everyday user experience should use understandable access profiles
and actions rather than requiring users to configure raw CRUD
permissions.

Internal `<module>:read` and `<module>:write` primitives remain beneath
those user-facing access profiles and capabilities.

## 2. Module-defined capabilities

Each module declares the capabilities required to use its features.

For example, Care might define capabilities for viewing and managing
providers, appointments, encounters, care plans, and documents. Pantry
might define capabilities for viewing inventory, adding items, adjusting
quantities, and managing categories.

CRUD operations exist underneath as implementation primitives. The
shipped Kitchen manifests already declare ids such as `pantry:read` and
`pantry:write`. Those primitives stay. They are not the primary
user-facing permission vocabulary.

Capabilities should express meaningful module actions, such as:

- View appointments.
- Manage appointments.
- View encounters.
- Manage care plans.
- View pantry inventory.
- Modify pantry inventory.

Modules should avoid unnecessarily granular permission lists. Related
operations can be grouped into capabilities that users can understand.

## 3. User-facing access profiles

Core should support reusable access profiles or presets that map to
module capabilities.

Illustrative profiles include:

- **No access / Private:** No access through that sharing
  relationship.
- **View only:** Read permitted information without modifying it.
- **Collaborate:** View and contribute or edit within defined limits.
- **Full management:** Manage the module's ordinary records and
  functions.
- **Custom:** Advanced configuration for users who need finer control.

These are conceptual presets. Each module may expose appropriate
profiles and map them to its own capabilities. Profiles must not imply
access to Sensitive information unless that is explicitly included in
the policy.

## 4. Separate administration, management, and data permissions

Installation administration, delegated management, and module data
capabilities are distinct.

Examples of administration include managing login configuration,
initiating password recovery, or enabling a module for the installation.

Examples of data permissions include viewing or managing another
person's appointments, food logs, or pantry.

Granting module management must not automatically grant authority to
change login credentials or administer the installation. Granting server
administration must not automatically grant ordinary access to personal
data, and must not grant authority to assign that access.

**Decided management limits:**

- Personal data owners control sharing and access.
- Login-capable adults solely control management access to their
  personal data.
- Managers receive only explicitly granted authority. They cannot
  expand or re-delegate unless explicitly authorized. Delegated
  permissions cannot exceed the grantor's authority.
- Server administrators cannot grant themselves or others access to
  personal data.
- A private household record stays household-owned. Only its privacy
  controller, or an explicitly authorized delegate, changes its
  visibility. The controller is initially the creator unless
  designated otherwise.
- Household administration cannot override an individual's privacy
  restrictions.

Household `ADMIN` role scope, and guardianship versus subject-restriction
precedence, remain open.

## 5. Authorization dimensions

A protected operation may depend on:

- Actor identity and identity state.
- Target record and ownership scope (Personal or Household).
- Household membership or another valid access relationship.
- Module capability, including the internal read/write primitive.
- Resource-level sharing or privacy restrictions, including the
  privacy controller.
- Record-level sensitivity. Field-level sensitivity is a later
  capability.
- Additional consent, subject-restriction, or legal or guardianship
  constraints represented by the system.
- Requested operation, such as view, modify, delete, or download.

Core must make the final authorization decision. Modules must not
independently bypass or replace the shared policy enforcement.

Locked and Hidden modules are device-level UI privacy layered on top of
this decision. They never grant access the service would deny.

## 6. Central enforcement

Authorization must be enforced server-side on every relevant access
path, including:

- API requests.
- Record reads and writes.
- Search and filtering.
- Exports and downloads.
- Widgets and dashboards.
- Notifications and notification previews.
- Background jobs and scheduled processes.
- Integrations and synchronization.
- File access and document previews.
- Cross-module events.

Hiding a control in the user interface is not sufficient security.

When authorization cannot be established, access should fail closed.

Privacy restrictions stay effective across search, widgets,
notifications, exports, files, and cross-module events.

## 7. Record authorization and later field authorization

Module access does not necessarily grant access to every record in that
module.

The initial requirement is record-level restriction and record-level
sensitivity. A user may be permitted to open a household module and
still be denied a private or Sensitive record in that module.

Field-level sensitivity, including partial record projections that
withhold selected fields, is a future capability. Until that capability
exists, modules must not treat field-level hiding as an initial
requirement, and must not leak a record the caller cannot open.

## 8. Revocation and policy changes

Permission changes must apply to subsequent authorization checks. Cached
permissions, sessions, background jobs, download links, and other
derived access mechanisms must not preserve revoked access beyond an
explicitly designed and secure validity period.

A creator must not retain access merely because they created a record.

Permission and management changes are audited.

## 9. Implementation boundary

The exact policy engine, schema, permission identifiers, cache
invalidation strategy, and API contracts remain open for technical
design. The required contract is centralized, server-side, consistent
enforcement across all modules and access paths, using the existing
`AuthorizationService` rather than a replacement system.
