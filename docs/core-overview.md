# Vita Core Architecture Overview

## 1. Purpose

Vita is a modular application suite. Individual modules serve different
purposes and have different real-world sharing and privacy expectations.
Vita Core provides the shared infrastructure that allows those modules
to work together without independently reinventing identity,
permissions, privacy, auditing, and notifications.

Core should be extensible enough to support future modules without
requiring a redesign of foundational systems.

The locked Core v2 decisions are indexed in
[core-foundation.md](core-foundation.md). Questions that remain open are
in [open-questions.md](open-questions.md).

## 2. Architectural responsibilities

Vita Core is responsible for:

- User identity, login state, and authentication integration.
- Server-level identity and installation administration.
- Household membership and delegated management of another person's
  Vita information.
- Personal and Household ownership scopes, plus attribution
  conventions.
- Centralized capability-based authorization.
- Record-level sensitivity enforcement. Field-level sensitivity is a
  later capability.
- Mandatory audit logging and a hideable user-visible access-history
  interface.
- Configurable notification delivery based on events and user
  preferences.
- Data lifecycle and audit-retention foundations.

Individual modules are responsible for their domain-specific records and
workflows, including declaring their capabilities, ownership defaults,
privacy expectations, sensitivity defaults, audit events, and
notification categories.

## 3. Key conceptual distinctions

The architecture must not conflate the following concepts:

---

Concept Question it answers

---

Identity Which person is involved?

Authentication Can this person sign in, and how?

Administration Who can configure and administer
the Vita installation and
identities?

Management Who is authorized to manage another
person's Vita information?

Ownership Whose data is this: a person, or a
household?

Attribution Who created, changed, or performed
an action?

Authorization Who may perform a particular
operation on a resource?

Sensitivity Does particular information require
additional protection?

Audit What meaningful access or change
actually occurred?

Notification Should someone be interrupted or
informed about an event?
-----------------------------------------------------------------------

A user's ability to administer the installation does not automatically
grant access to personal data, and it does not grant authority to assign
that access. A record creator does not automatically own the record.
`createdById` records who created the row. Disabling notifications does
not disable auditing. Hiding the access-history interface does not
disable logging.

## 4. Shared authorization flow

Every module must use the centralized authorization service for
protected operations. At a conceptual level, Core evaluates:

1.  Is the actor authenticated, or otherwise a recognized principal, and
    is the identity in an allowed state?
2.  What is the target resource and its ownership scope (Personal or
    Household)?
3.  Does the actor have a valid access path to that owner or scope,
    including sharing, management, and the privacy controller where
    those apply?
4.  Does the actor have the required module capability?
5.  Do record-level rules or sharing restrictions apply?
6.  Is the record Sensitive, and does the actor have the additional
    authorization that classification requires?
7.  Are there additional consent, subject-restriction, or legal or
    guardianship constraints represented by the system?
8.  Is the requested operation permitted?

The exact policy evaluation order and internal API remain implementation
decisions, but enforcement must occur server-side for every relevant
access path. Internal `<module>:read` and `<module>:write` primitives
remain beneath user-facing access profiles and capabilities.

Locked and Hidden modules are device-level UI privacy layered on top of
this authorization. They do not grant access the service would deny.

## 5. Shared event flow

Modules report meaningful domain events to Core. Core can then:

- Write an audit event when the action is in the mandatory set, or
  aggregate or exclude an ordinary household read.
- Determine the data owner or owners whose information was affected.
- Evaluate notification preferences.
- Deliver an appropriate notification, if configured, after a fresh
  authorization check at delivery time.
- Preserve a reference to the affected resource for navigation,
  subject to later authorization checks.

Audit and notification responsibilities are separate. Audit logging is
mandatory; notification delivery is configurable. Privacy restrictions
stay effective across search, widgets, notifications, exports, files,
and cross-module events.

## 6. Foundational principles

- Every person represented in Vita has a User identity, even if login
  is disabled.
- Authentication credentials and sessions are separate from the
  underlying User identity. A non-login user can activate login later
  without losing records or changing user ids.
- Ownership is explicit and independent of authorship.
- Data is Personal or Household. Collaborative participation is an
  interaction and attribution layer, not a third ownership scope.
- Not all data is sensitive, and not all modules are private by
  nature.
- Modules define their own domain-specific privacy, sharing, and
  sensitivity defaults. Users may raise sensitivity and cannot lower
  mandatory protections.
- Core centrally enforces authorization and sensitivity restrictions.
- Audit logging cannot be disabled through ordinary application
  settings. The access-history interface may be hidden.
- Notification preferences never suppress audit recording.
- Revoking access changes authorization, not ownership or historical
  attribution.
- Household data stays household-owned when a member leaves.
  Contributions and attribution are preserved.
- Application-level controls cannot guarantee secrecy from a
  technically privileged server administrator with direct access to
  server storage, databases, application files, or backups.

## 7. Scope boundaries

This architecture does not yet prescribe:

- A final relational schema or database technology.
- Exact API routes, permission identifiers, or event schemas.
- A complete legal/guardianship rules engine, including which
  arrangement takes precedence when guardianship conflicts with a
  subject restriction.
- A complete jurisdiction-specific healthcare confidentiality engine.
- End-to-end encryption or protection against a hostile server
  administrator.
- Final notification defaults for every module.
- Every possible permission profile or custom policy combination.
- The still-open product-policy questions listed in
  [open-questions.md](open-questions.md).

These should be evaluated and designed at the appropriate implementation
or module-design stage without violating the foundational contracts.
