# Households and Delegated Management

## 1. Purpose

Households provide a way to group users and support shared household
resources. Management relationships allow one user to help manage
another user's Vita information.

Household membership, management authority, and data access are related
but distinct concepts.

## 2. Households

A household is a grouping that can provide context for shared resources
and household membership.

A household may include multiple User accounts. Membership alone must
not automatically grant unrestricted access to every member's personal
data.

Household membership may be used by modules when deciding which users
are eligible to access household-scoped resources, subject to the
relevant permissions.

## 3. Delegated management

A user may be authorized to manage another user's Vita information.

Examples include:

-   A parent managing a child's appointments and medication information.
-   A spouse helping manage another spouse's care schedule.
-   A caregiver assisting someone who cannot or does not wish to manage
    their own records.
-   A user delegating selected responsibilities to another person.

The architecture should support both broad and limited management. A
manager may have extensive access to selected modules without having
unrestricted access to every module or sensitive field.

## 4. Management is not ownership

A manager does not become the owner of records they create or modify on
behalf of someone else.

For example, if Andrew schedules a medical appointment for Carla:

-   Carla is the subject/owner of the appointment.
-   Andrew is recorded as the creator or actor.
-   The appointment remains Carla's data.
-   If Andrew's access is revoked, he does not retain access merely
    because he created the appointment.

This rule applies across modules.

## 5. Management is not server administration

A person who manages another user's Vita data does not thereby become a
server administrator.

Likewise, a server administrator does not automatically become a data
manager or receive ordinary application access to personal records.

## 6. Permission model

Management relationships establish a potential basis for delegated
access, but they do not have to grant unrestricted access by themselves.

Actual access is determined by the centralized authorization system,
including module capabilities, resource ownership, sharing rules, and
sensitivity restrictions.

The data model should represent who manages whom and whether that
relationship is active. The detailed real-world reason for the
relationship need not become a complex universal legal model in Core
unless a demonstrated requirement emerges.

## 7. Relationship changes

Changing or ending a management relationship must not change record
ownership.

When management authority is revoked:

-   The authorization change takes effect for subsequent requests.
-   The former manager loses access unless another independent
    authorization path exists.
-   Records remain with their original owner or ownership scope.
-   Historical authorship and modification attribution remain intact.
-   The former manager does not retain access through creator identity.
-   Relevant permission and relationship changes are audited.

## 8. Household membership changes

Removing a user from a household must not silently delete or transfer
that user's personal data.

Household-owned and collaborative data require explicit lifecycle rules
for departure, household dissolution, or membership changes. These rules
should be defined consistently by Core and, where domain-specific
behavior is necessary, by the affected module.

## 9. Scenarios to consider during design

Module designers should consider users who:

-   Manage their own data independently.
-   Have another person manage all or part of their data.
-   Receive read-only assistance.
-   Share selected information with household members.
-   Need long-term or lifelong assistance.
-   Later gain or lose the ability or desire to manage their own
    information.

The architecture should not assume that every managed user will
eventually become independent, nor that every household member should
have access to everyone else's information.
