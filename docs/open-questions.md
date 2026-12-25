# Open Questions and Architecture Review Checklist

## 1. Purpose

This document identifies details that have intentionally not been
finalized. Reviewers should evaluate whether the current architecture is
coherent, complete, secure, and practical without treating every open
item as a blocker.

Locked Core v2 decisions are indexed in
[core-foundation.md](core-foundation.md). Do not silently convert an
open question into a settled requirement.

## 2. Decided

The following items are settled by the Core v2 decisions:

- **Ownership scopes.** There are two ownership scopes only: Personal
  and Household. Collaborative participation is an interaction and
  attribution layer, not a third ownership type. Shopping Lists and
  Meal Planning are household-owned. `createdById` is attribution, not
  ownership.
- **Initial sensitivity tiers.** Standard and Sensitive.
- **Field-level timing.** Sensitivity is record-level first.
  Field-level sensitivity is a future capability, not an initial
  requirement.
- **Audit minimums.** Audit is mandatory and non-disableable. At
  minimum it records data creation, modification, and deletion;
  permission and management changes; administrative actions; downloads
  and exports; and Sensitive-data access. Ordinary household reads are
  aggregated or excluded. Users may hide the access-history interface
  without disabling logging. Entries keep a minimal sensitive payload
  and support navigation subject to fresh authorization.
- **Delegation limits.** Personal data owners control sharing.
  Login-capable adults solely control management of their personal
  data. Managers receive only explicit, non-escalating,
  non-re-delegable authority that cannot exceed the grantor. Server
  administrators get no automatic personal-data access and cannot
  grant themselves or others access to personal data. Initial managers
  for non-login users are set during provisioning and reviewed at
  login activation. Subject restrictions and legal or guardianship
  arrangements must be accounted for.

## 3. Still open: product-policy questions

These questions are not decided. Implementation must not invent answers.

- **Guardianship versus subject restrictions:** which takes precedence
  when a legal or guardianship arrangement conflicts with a
  restriction set by the subject. Needed before management of
  restricted subjects is fully enforced.
- **Household audit visibility:** who in a household may see audit and
  access history for household-owned records. Needed before the
  access-history UI exposes household records.
- **Household `ADMIN` role scope:** what the existing
  `HouseholdMember.role` household `ADMIN` may do, within the rule
  that household administration cannot override individual privacy.
- **Lifecycle policies:** suspension and deactivation, deletion and
  recovery windows, household departure and dissolution (including
  private records left behind by a departed member), household
  retention, personal retention, audit retention, and backup and
  restore handling. Required before those features ship.
- **Food Log migration choice:** whether existing household-visible
  entries keep their current access or transition to Personal. Food
  Log is Personal by default going forward. Step 5 applies Personal
  for existing rows and records that policy in `FoodLogAccessMigration`.
  Switching to household-visible access is documented in
  [food-log-migration.md](food-log-migration.md).

## 4. Data model and ownership

Still open as implementation detail, not as a third ownership scope:

- What is the cleanest schema for Personal and Household ownership?
- Should ownership be represented through a common owner-scope
  abstraction limited to those two scopes?
- How should records represent both a subject User identity and a
  separate owning scope?
- Which records need participants or contributors?
- How should a private household record store its privacy controller?
- How should cross-module references preserve ownership and
  authorization?
- How should ownership transfer, copying, and linking differ?

## 5. Identity and administration

- What identity states and transitions are required beyond the
  conceptual set already named?
- How should login activation work for a pre-existing User identity?
- What administrator roles are needed initially?
- Which administrative actions require step-up authentication or
  additional confirmation?
- How should credential recovery work without exposing or changing
  domain identity?

## 6. Management and households

- What is the minimum management-relationship model?
- Can a User identity have multiple managers?
- Can a manager manage multiple User identities?
- How should household membership interact with resource access,
  within the decided rule that membership does not grant unrestricted
  personal-data access?
- How should management relationships be revoked or transferred?

Household departure, dissolution, and household `ADMIN` role scope are
listed in section 3 and stay open.

## 7. Authorization

- What is the permission/capability declaration format?
- How are module capabilities mapped to user-facing access profiles,
  while internal `<module>:read` / `<module>:write` primitives remain?
- How are custom profiles represented without creating an unmanageable
  permission matrix?
- How are resource-level sharing rules combined with module
  permissions?
- What cache invalidation and revocation guarantees are required?
- How are file downloads, signed URLs, exports, search indexes, and
  background jobs protected?
- How should authorization failures be represented without leaking
  resource existence or protected metadata?

## 8. Sensitivity and privacy

Decided: initial levels are Standard and Sensitive; enforcement is
record-level first.

Still open:

- How are Sensitive records declared in module schemas?
- How will later field-level projections be enforced, when that
  capability is built?
- How should legally protected or specially restricted information be
  represented, without adding a third initial sensitivity tier?
- How should sensitivity apply to derived data, summaries, AI
  features, and search indexes?

## 9. Audit

Decided: the minimum event set, aggregation or exclusion of ordinary
household reads, hideable UI, minimal payload, and fresh authorization
on navigation.

Still open:

- Who in a household may see audit history for household-owned
  records? (section 3)
- Can later field-level Sensitive access be measured reliably?
- What event schema supports resource navigation across modules?
- How are deleted resources represented in historical entries?
- What retention period applies to audit records? (section 3)
- What protections prevent ordinary administrators from silently
  altering audit history?
- Should audit exports be supported?
- How should direct infrastructure access be disclosed as outside
  application audit visibility?

## 10. Notifications

- What is the common event-to-notification contract?
- Which defaults should Core provide?
- How are module-specific categories declared?
- How should summaries, batching, deduplication, and rate limits work?
- How are Sensitive notification previews protected?
- How should notifications behave when permissions are revoked before
  delivery?

Discreet notifications never name a Hidden module. That rule is decided.

## 11. Data lifecycle

The seven lifecycle areas and their policies are listed in section 3 and
stay open. Related implementation questions:

- How are Personal and Household records handled on identity deletion,
  once the deletion policy is decided?
- What happens to audit references after deletion, once audit
  retention is decided?
- What backup-retention and deletion guarantees can be made, once
  backup policy is decided?
- How are legal holds or other retention obligations represented?

## 12. Security and operational model

- What threat model is Vita targeting?
- What protection is expected against other ordinary users?
- What protection is expected against application administrators?
- What protection is expected against a server operator with database
  and filesystem access?
- Are encryption-at-rest and key-management requirements sufficient
  for the intended deployment model?
- Is end-to-end encryption out of scope, or should the architecture
  preserve a future path to it?
- How are secrets, logs, backups, and operational diagnostics
  protected?

## 13. Suggested review tasks

Please evaluate the documentation for:

1.  Conceptual inconsistencies or contradictory requirements.
2.  Missing foundational concepts that would force a later schema
    redesign.
3.  Unclear boundaries between Core and modules.
4.  Authorization bypass risks, especially through search, files,
    notifications, exports, widgets, events, and background jobs.
5.  Ownership edge cases involving Household data, private household
    records, and collaborative participation.
6.  Audit completeness and limitations.
7.  Data lifecycle and revocation risks.
8.  Over-engineering or unnecessary abstractions.
9.  A practical minimum viable implementation sequence.
10. Requirements that should be made explicit before database schema and
    API design.

Please distinguish between: - A genuine architectural defect. - A
missing implementation detail that can be decided later. - A
module-specific design concern. - A policy or legal question. - An
optional future enhancement.

Do not silently convert open questions into settled requirements.
Recommend changes with rationale and identify which documents they
affect.
