# Vita Core Foundation

> **Status:** Index of the Core Foundation documents, reconciled with the
> ten locked Core v2 decisions on 2026-12-25.
> **Epic:** [#117](https://github.com/android272/vita/issues/117).
> **Product scope:** [DESIGN.md](../DESIGN.md).
> **Platform specs:** [ARCHITECTURE.md](ARCHITECTURE.md),
> [DATA_MODEL.md](DATA_MODEL.md), [MODULES.md](MODULES.md), [UX.md](UX.md).

This page lists the Core Foundation documents, states the locked Core v2
decisions, and points at the product-policy questions that are still
open. Implementation must not invent answers to those open questions.

Core v2 is an incremental evolution of the platform already in this
repository. It preserves `AuthorizationService`, module manifests, the
typed event bus, `FileAsset`, and the internal `<module>:read` /
`<module>:write` permission primitives. User-facing access profiles and
capabilities sit above those primitives.

## Core Foundation documents

| Document                                                                 | Owns                                                                      |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| [core-overview.md](core-overview.md)                                     | Core responsibilities, conceptual distinctions, and shared flows          |
| [identity-authentication-admin.md](identity-authentication-admin.md)     | User identity, credentials, sessions, and server administration           |
| [households-management.md](households-management.md)                     | Household membership and delegated management                             |
| [data-ownership.md](data-ownership.md)                                   | Personal and Household ownership, attribution, and the privacy controller |
| [permissions-authorization.md](permissions-authorization.md)             | Capabilities, access profiles, and centralized authorization              |
| [privacy-sensitivity.md](privacy-sensitivity.md)                         | Standard and Sensitive classifications, and privacy across access paths   |
| [audit-access-history.md](audit-access-history.md)                       | Mandatory audit logging and hideable access history                       |
| [notifications.md](notifications.md)                                     | Optional notification delivery, separate from audit                       |
| [data-lifecycle-retention.md](data-lifecycle-retention.md)               | The seven lifecycle areas and what is already decided                     |
| [module-integration-requirements.md](module-integration-requirements.md) | What every module must declare and enforce                                |
| [user-agreements.md](user-agreements.md)                                 | User and administrator acknowledgements                                   |
| [open-questions.md](open-questions.md)                                   | Decided items and the questions that remain open                          |

## Locked decisions

These ten decisions are settled. Seven come from the Core decisions.
Three product-policy decisions unblock Core v2: Food Log default
ownership (folded into decision 4), the privacy controller (folded into
decision 3), and adult management authority (folded into decision 5).
They are listed below as nine numbered items, matching epic #117.

1. **Two ownership scopes only: Personal and Household.** Collaborative
   participation is an interaction and attribution layer, not a third
   ownership type. Every contribution keeps creator (`createdById`) and
   modifier (`updatedById`) attribution independently of who owns the
   record. `createdById` is attribution, not ownership. Shopping Lists
   and Meal Planning are household-owned.
2. **Household-oriented Kitchen modules.** Recipes, Pantry, Meal
   Planning, and Shopping Lists are household-oriented by default, with
   collaboration as the normal experience. Individual records may be
   made private without making the whole module private. Household
   administration cannot automatically override an individual's privacy
   restrictions.
3. **Privacy controller for private household records.** A private
   record inside a household module stays household-owned and has a
   separate privacy controller, initially the creator unless explicitly
   designated otherwise. Only that controller, or an explicitly
   authorized delegate, can change its visibility.
4. **Food Log is Personal by default.** Explicit sharing and management
   enable collaboration. Existing entries receive a deliberate migration
   policy that preserves or explicitly transitions their current access.
   The migration choice itself is still open.
5. **Personal data, management, and administration.**
   - Personal data owners control sharing and access.
   - Login-capable adults solely control management access to their
     personal data. Administrators cannot grant it on their behalf.
   - Managers receive only explicitly granted authority. They cannot
     expand or delegate their permissions unless explicitly authorized,
     and delegated permissions cannot exceed the authority of the person
     granting them.
   - Server administrators do not automatically receive access to
     personal records or the ability to grant themselves or others
     access to personal data.
   - Initial managers for non-login users are established explicitly
     during provisioning and are subject to review when the person
     activates their login.
   - Subject restrictions and applicable legal or guardianship
     arrangements must be accounted for. Which takes precedence when
     they conflict is still open.
6. **Mandatory Core audit logging.** Audit is a required Core service,
   not an optional module. At minimum it records data creation,
   modification, and deletion; permission and management changes;
   administrative actions; downloads and exports; and Sensitive-data
   access. Ordinary household reads are aggregated or excluded so they
   do not create audit noise. Users may hide the audit-history interface
   but cannot disable logging. Entries avoid storing sensitive content
   unnecessarily and support navigation to the relevant resource,
   subject to fresh authorization checks.
7. **Sensitivity and privacy.** Initial sensitivity levels are Standard
   and Sensitive. Sensitivity is record-level first; field-level
   sensitivity is a future capability. Modules define their default and
   mandatory sensitivity. Users may raise sensitivity but cannot lower
   mandatory protections. Privacy restrictions stay effective across
   search, widgets, notifications, exports, files, and cross-module
   events.
8. **Identity and data lifecycle.** Every person represented in Vita has
   a User identity, whether or not they can log in. Authentication
   credentials and sessions are separate from User identity, so a
   non-login user can activate login later without losing existing
   records or changing user ids. Household data stays household-owned
   when a member leaves, and contributions and attribution are not
   discarded because membership changes. Policies for the seven
   lifecycle areas must be defined before deletion or departure features
   ship. Those policies are still open.
9. **Preserve existing architecture.** Reconcile existing code and
   documentation with these decisions rather than replacing systems.
   Internal module-level read/write permissions stay where appropriate,
   while user-facing access profiles and capabilities stay
   understandable.

The seven lifecycle areas named in decision 8 are: suspension and
deactivation, deletion and recovery, household departure and
dissolution, household retention, personal retention, audit retention,
and backups and restoration.

## Related settled rules

These rules are required Core v2 documentation content. They sit with
the locked decisions above.

- **`createdById` is attribution.** It records who created the row. It
  is not ownership. Modifier attribution is `updatedById`.
- **Internal primitives remain.** `<module>:read` / `<module>:write`
  stay beneath user-facing access profiles and capabilities.
- **Locked and Hidden are device-level UI privacy.** They sit on top of
  authorization (`DESIGN.md` section 6.3, `docs/ARCHITECTURE.md`
  section 7, `docs/UX.md` section 8). They do not grant access
  `AuthorizationService` would deny, and they do not change another
  member's access. Discreet notifications never name a Hidden module.

## Still open

These product-policy questions are not decided. Record them as open.
Do not invent answers in docs, schema, or code.

- **Guardianship versus subject restrictions:** which takes precedence
  when a legal or guardianship arrangement conflicts with a restriction
  set by the subject.
- **Household audit visibility:** who in a household may see audit and
  access history for household-owned records.
- **Household `ADMIN` role scope:** what the existing
  `HouseholdMember.role` household `ADMIN` may do, within the rule that
  household administration cannot override individual privacy.
- **Lifecycle policies:** suspension and deactivation, deletion and
  recovery windows, household departure and dissolution (including
  private records left behind by a departed member), household,
  personal, and audit retention, and backup and restore handling.
- **Food Log migration choice:** whether existing household-visible
  entries keep their current access or transition to Personal.

The full list, including implementation details that can wait, is in
[open-questions.md](open-questions.md).

## How this relates to Phase 1

Phase 1 Kitchen behavior that already ships stays in force until the
Core v2 steps land: the open household-member policy, shopping-item
visibility, and household-visible Food Log entries. Core v2 replaces the
earlier plan that treated later authorization as admin-granted module
permissions with admin-visible audit logs. Phase 3 Locked and Hidden
remain that user's device-level UI privacy, layered on authorization.

The Core v2 implementation steps are listed on epic
[#117](https://github.com/android272/vita/issues/117). Step 0 is this
documentation reconciliation
([#118](https://github.com/android272/vita/issues/118)).
