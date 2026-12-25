# Households and Delegated Management

## 1. Purpose

Households provide a way to group people and support shared household
resources. Management relationships allow one person to help manage
another person's Vita information.

Household membership, management authority, and data access are related
but distinct concepts.

## 2. Households

A household is a grouping that can provide context for shared resources
and household membership.

A household may include multiple User identities, including people who
cannot log in. Membership alone must not automatically grant
unrestricted access to every member's personal data.

Household membership may be used by modules when deciding which people
are eligible to access household-scoped resources, subject to the
relevant permissions, per-record privacy, and the privacy controller
where a household record has been made private.

Household administration cannot automatically override an individual's
privacy restrictions. What the existing household `ADMIN` role may do,
within that rule, is still open. See
[open-questions.md](open-questions.md).

## 3. Delegated management

A person may be authorized to manage another person's Vita information.

Examples include:

- A parent managing a child's appointments and medication information.
- A spouse helping manage another spouse's care schedule.
- A caregiver assisting someone who cannot or does not wish to manage
  their own records.
- A person delegating selected responsibilities to another person.

The architecture should support both broad and limited management. A
manager may have extensive access to selected modules without having
unrestricted access to every module or Sensitive record.

**Management limits (decided):**

- Personal data owners control sharing and access.
- Login-capable adults solely control management access to their
  personal data. Administrators cannot grant it on their behalf.
- Managers receive only explicitly granted authority.
- Managers cannot expand or delegate their permissions unless
  explicitly authorized.
- Delegated permissions cannot exceed the authority of the person
  granting them.
- Server administrators do not automatically receive access to
  personal records or the ability to grant themselves or others that
  access.
- Initial managers for non-login users are established explicitly
  during provisioning and are subject to review when the person
  activates login.
- Subject restrictions and applicable legal or guardianship
  arrangements must be accounted for.

Which arrangement takes precedence when a legal or guardianship
arrangement conflicts with a restriction set by the subject is still
open.

## 4. Management is not ownership

A manager does not become the owner of records they create or modify on
behalf of someone else.

For example, if Andrew schedules a medical appointment for Carla:

- Carla is the subject and owner of the appointment.
- Andrew is recorded as the creator or actor (`createdById`).
- The appointment remains Carla's data.
- If Andrew's access is revoked, he does not retain access merely
  because he created the appointment.

This rule applies across modules. `createdById` is attribution, not
ownership.

## 5. Management is not server administration

A person who manages another person's Vita data does not thereby become
a server administrator.

Likewise, a server administrator does not automatically become a data
manager or receive ordinary application access to personal records, and
cannot grant that access.

## 6. Permission model

Management relationships establish a potential basis for delegated
access, but they do not have to grant unrestricted access by themselves.

Actual access is determined by the centralized authorization system,
including module capabilities, resource ownership, sharing rules, the
privacy controller for private household records, and sensitivity
restrictions.

The data model should represent who manages whom and whether that
relationship is active. The detailed real-world reason for the
relationship need not become a complex universal legal model in Core
unless a demonstrated requirement emerges.

Internal `<module>:read` and `<module>:write` primitives remain beneath
user-facing access profiles.

## 7. Relationship changes

Changing or ending a management relationship must not change record
ownership.

When management authority is revoked:

- The authorization change takes effect for subsequent requests.
- The former manager loses access unless another independent
  authorization path exists.
- Records remain with their original owner or ownership scope.
- Historical authorship and modification attribution remain intact.
- The former manager does not retain access through creator identity.
- Relevant permission and relationship changes are audited.

## 8. Household membership changes

Removing a person from a household must not silently delete or transfer
that person's personal data.

Household data stays household-owned when a member leaves. Contributions
and attribution are not discarded because membership changes.

Policies for household departure and dissolution, including private
records left behind by a departed member, are still open. Those rules
must be defined before departure features ship. They should be defined
consistently by Core and, where domain-specific behavior is necessary,
by the affected module.

## 9. Scenarios to consider during design

Module designers should consider people who:

- Manage their own data independently.
- Have another person manage all or part of their data.
- Receive read-only assistance.
- Share selected information with household members.
- Need long-term or lifelong assistance.
- Later gain or lose the ability or desire to manage their own
  information.
- Exist in Vita without login, then activate login later.

The architecture should not assume that every managed person will
eventually become independent, nor that every household member should
have access to everyone else's information.
