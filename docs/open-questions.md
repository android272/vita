# Open Questions and Architecture Review Checklist

## 1. Purpose

This document identifies details that have intentionally not been
finalized. Reviewers should evaluate whether the current architecture is
coherent, complete, secure, and practical without treating every open
item as a blocker.

## 2. Data model and ownership

-   What is the cleanest schema for personal, household, and
    collaborative ownership?
-   Should ownership be represented through a common owner-scope
    abstraction?
-   How should records represent both a subject User and a separate
    owning scope?
-   Which records need participants or contributors?
-   How should cross-module references preserve ownership and
    authorization?
-   How should ownership transfer, copying, and linking differ?

## 3. Identity and administration

-   What account states and transitions are required?
-   How should login activation work for a pre-existing User identity?
-   What administrator roles are needed initially?
-   Which administrative actions require step-up authentication or
    additional confirmation?
-   How should credential recovery work without exposing or changing
    domain identity?

## 4. Management and households

-   What is the minimum management-relationship model?
-   Can a User have multiple managers?
-   Can a manager manage multiple Users?
-   How should household membership interact with resource access?
-   What happens to household-owned data when a household is dissolved?
-   What happens when a user leaves a household?
-   How should management relationships be revoked or transferred?

## 5. Authorization

-   What is the permission/capability declaration format?
-   How are module capabilities mapped to user-facing access profiles?
-   How are custom profiles represented without creating an unmanageable
    permission matrix?
-   How are resource-level sharing rules combined with module
    permissions?
-   What cache invalidation and revocation guarantees are required?
-   How are file downloads, signed URLs, exports, search indexes, and
    background jobs protected?
-   How should authorization failures be represented without leaking
    resource existence or protected metadata?

## 6. Sensitivity and privacy

-   What sensitivity levels are needed for the first release?
-   How are sensitive fields declared in module schemas?
-   How are partial record projections enforced?
-   Can users override module defaults, and which classifications must
    remain non-overridable?
-   How should legally protected or specially restricted information be
    represented?
-   How should sensitivity apply to derived data, summaries, AI
    features, and search indexes?

## 7. Audit

-   Which events are mandatory for every module?
-   What constitutes a meaningful view or access event?
-   Can sensitive-field access be measured reliably?
-   What event schema supports resource navigation across modules?
-   How are deleted resources represented in historical entries?
-   What retention period applies to audit records?
-   What protections prevent ordinary administrators from silently
    altering audit history?
-   Should audit exports be supported?
-   How should direct infrastructure access be disclosed as outside
    application audit visibility?

## 8. Notifications

-   What is the common event-to-notification contract?
-   Which defaults should Core provide?
-   How are module-specific categories declared?
-   How should summaries, batching, deduplication, and rate limits work?
-   How are sensitive notification previews protected?
-   How should notifications behave when permissions are revoked before
    delivery?

## 9. Data lifecycle

-   What are the exact deletion and deactivation semantics?
-   How are personal, household, and collaborative records handled on
    account deletion?
-   What happens to audit references after deletion?
-   What backup-retention and deletion guarantees can be made?
-   How are legal holds or other retention obligations represented?

## 10. Security and operational model

-   What threat model is Vita targeting?
-   What protection is expected against other ordinary users?
-   What protection is expected against application administrators?
-   What protection is expected against a server operator with database
    and filesystem access?
-   Are encryption-at-rest and key-management requirements sufficient
    for the intended deployment model?
-   Is end-to-end encryption out of scope, or should the architecture
    preserve a future path to it?
-   How are secrets, logs, backups, and operational diagnostics
    protected?

## 11. Suggested review tasks for Grok Bot

Please evaluate the documentation for:

1.  Conceptual inconsistencies or contradictory requirements.
2.  Missing foundational concepts that would force a later schema
    redesign.
3.  Unclear boundaries between Core and modules.
4.  Authorization bypass risks, especially through search, files,
    notifications, exports, widgets, and background jobs.
5.  Ownership edge cases involving household and collaborative data.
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
