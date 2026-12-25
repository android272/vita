# Vita Core Architecture Overview

## 1. Purpose

Vita is a modular application suite. Individual modules serve different
purposes and have different real-world sharing and privacy expectations.
Vita Core provides the shared infrastructure that allows those modules
to work together without independently reinventing identity,
permissions, privacy, auditing, and notifications.

Core should be extensible enough to support future modules without
requiring a redesign of foundational systems.

## 2. Architectural responsibilities

Vita Core is responsible for:

-   User identity, account state, and authentication integration.
-   Server-level account administration.
-   Household membership and delegated account management.
-   Data ownership scopes and attribution conventions.
-   Centralized capability-based authorization.
-   Record-level and field-level sensitivity enforcement.
-   Mandatory audit logging and user-visible access history.
-   Configurable notification delivery based on events and user
    preferences.
-   Data lifecycle and audit-retention foundations.

Individual modules are responsible for their domain-specific records and
workflows, including declaring their capabilities, ownership defaults,
privacy expectations, sensitive fields, audit events, and notification
categories.

## 3. Key conceptual distinctions

The architecture must not conflate the following concepts:

  -----------------------------------------------------------------------
  Concept                             Question it answers
  ----------------------------------- -----------------------------------
  Identity                            Which person or account is
                                      involved?

  Authentication                      Can this account sign in, and how?

  Administration                      Who can configure and administer
                                      the Vita installation and accounts?

  Management                          Who is authorized to manage another
                                      user's Vita information?

  Ownership                           Whose data is this, or which
                                      household/group owns it?

  Attribution                         Who created, changed, or performed
                                      an action?

  Authorization                       Who may perform a particular
                                      operation on a resource?

  Sensitivity                         Does particular information require
                                      additional protection?

  Audit                               What meaningful access or change
                                      actually occurred?

  Notification                        Should someone be interrupted or
                                      informed about an event?
  -----------------------------------------------------------------------

A user's ability to administer accounts does not automatically grant
access to their data. A record creator does not automatically own the
record. Disabling notifications does not disable auditing.

## 4. Shared authorization flow

Every module must use the centralized authorization service for
protected operations. At a conceptual level, Core evaluates:

1.  Is the actor authenticated and is the account in an allowed state?
2.  What is the target resource and its ownership scope?
3.  Does the actor have a valid access path to that owner or scope?
4.  Does the actor have the required module capability?
5.  Do record-level rules or sharing restrictions apply?
6.  Are any fields or attachments sensitive or restricted?
7.  Are there additional consent or legal restrictions represented by
    the system?
8.  Is the requested operation permitted?

The exact policy evaluation order and internal API remain implementation
decisions, but enforcement must occur server-side for every relevant
access path.

## 5. Shared event flow

Modules report meaningful domain events to Core. Core can then:

-   Write an audit event.
-   Determine the data owner or owners whose information was affected.
-   Evaluate notification preferences.
-   Deliver an appropriate notification, if configured.
-   Preserve a reference to the affected resource for navigation,
    subject to later authorization checks.

Audit and notification responsibilities are separate. Audit logging is
mandatory; notification delivery is configurable.

## 6. Foundational principles

-   Every person represented in Vita has a User identity, even if login
    is disabled.
-   Authentication is separate from the underlying User identity.
-   Ownership is explicit and independent of authorship.
-   Data may be personal, household-owned, or collaborative.
-   Not all data is sensitive, and not all modules are private by
    nature.
-   Modules define their own domain-specific privacy and sharing
    expectations.
-   Core centrally enforces authorization and sensitivity restrictions.
-   Audit logging cannot be disabled through ordinary application
    settings.
-   Notification preferences never suppress audit recording.
-   Revoking access changes authorization, not ownership or historical
    attribution.
-   Application-level controls cannot guarantee secrecy from a
    technically privileged server administrator with direct access to
    server storage, databases, application files, or backups.

## 7. Scope boundaries

This architecture does not yet prescribe:

-   A final relational schema or database technology.
-   Exact API routes, permission identifiers, or event schemas.
-   A complete legal/guardianship rules engine.
-   A complete jurisdiction-specific healthcare confidentiality engine.
-   End-to-end encryption or protection against a hostile server
    administrator.
-   Final notification defaults for every module.
-   Every possible permission profile or custom policy combination.

These should be evaluated and designed at the appropriate implementation
or module-design stage without violating the foundational contracts.
