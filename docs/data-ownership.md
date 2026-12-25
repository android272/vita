# Data Ownership and Attribution

## 1. Purpose

Vita must distinguish whose information a record represents, which scope
owns it, and who performed actions on it.

Ownership must never be inferred from the logged-in user, record
creator, or person who last modified the record. `createdById` is
attribution: who created the row. It is not ownership.

## 2. Ownership scopes

Vita supports two foundational ownership scopes: Personal and Household.

Collaborative participation is an interaction and attribution layer. It
is not a third ownership type. Participants and contributors are tracked
separately from ownership. Collaboration does not imply that every
participant has identical permissions.

### 2.1 Personal data

Personal data belongs to an individual User identity.

Examples include:

- A person's food log. Food Log is Personal by default.
- Their medical records and appointments.
- Personal documents.

The owner controls sharing through the authorization system, subject to
legitimate management arrangements and applicable restrictions.
Login-capable adults solely control management access to their personal
data.

Existing Food Log entries that Phase 1 currently shows to the household
need a deliberate migration policy. Whether those entries keep their
current access or transition to Personal is still open. See
[open-questions.md](open-questions.md).

### 2.2 Household data

Household data belongs to a household rather than an individual member.

Examples include:

- Recipes, Pantry, Meal Planning, and Shopping Lists. These Kitchen
  modules are household-oriented by default.
- Shared household resources.
- The household `Food` catalog.

Household data must not accidentally become the personal property of
whichever member created it. When a member leaves, household data stays
household-owned, and contributions and attribution are preserved.

Individual records in a household-oriented module may be made private
without making the whole module private. A private record stays
household-owned.

## 3. Privacy controller

A private record inside a household module stays household-owned and has
a separate privacy controller. The controller is initially the creator
unless explicitly designated otherwise.

Only that controller, or an explicitly authorized delegate, can change
the record's visibility. Household administration cannot automatically
override an individual's privacy restrictions.

## 4. Ownership, subject, creator, and modifier

These are distinct attributes and should not be collapsed into one
generic user reference.

Conceptually, records may need to identify:

- **Owner / owning scope:** The User identity or household to which
  the record belongs.
- **Subject:** The person the information is about, where applicable.
- **Created by (`createdById`):** The User identity or system process
  that created the record. This is attribution.
- **Last modified by (`updatedById`):** The actor responsible for the
  latest change. This is attribution.
- **Privacy controller:** For a private household record, the person
  who may change its visibility.
- **Participants / contributors:** Other people associated with the
  record through collaboration.
- **Access context:** The authority under which an actor performed the
  operation, where useful for audit and provenance.

Not every record needs every field, but the data model must preserve the
distinctions.

For example, an appointment created by Andrew for Carla is Carla's
appointment. Andrew is its creator, not its owner.

## 5. Authorization follows ownership and scope

Access is evaluated against the record's owner or owning scope, not
merely the actor who created it.

If Andrew creates a record on Carla's behalf and later loses access to
Carla's data, he must not retain access solely because he is the
creator.

Similarly, removing a household member must not automatically transfer
household-owned resources to that member or to another member without an
explicit lifecycle operation.

## 6. Module-defined ownership defaults

Each module must define its intended ownership patterns and sensible
defaults.

Decided Kitchen defaults:

- Recipes: household-oriented by default, with optional per-record
  privacy.
- Pantry: household-oriented by default, with optional per-record
  privacy.
- Meal Planning: household-owned, with collaboration as the normal
  experience and optional per-record privacy.
- Shopping Lists: household-owned, with collaboration as the normal
  experience. Phase 1 already enforces per-item visibility
  (`HOUSEHOLD`, `PRIVATE`, `SELECTED_USERS`).
- Food Log: Personal by default, with explicit sharing and management.
  The migration choice for existing entries is still open.
- Care: normally personal to the patient or subject, even when another
  person manages appointments or records.

A module may support more than one of the two ownership scopes. It must
not introduce a third ownership type for collaboration.

## 7. Data transfer, copying, and references

Copying, transferring, or linking records between ownership scopes must
be explicit.

The system should distinguish:

- Moving a record to a different owner or scope.
- Creating a copy under another owner or scope.
- Linking to a record without changing ownership.
- Adding or removing a participant or contributor.

These operations have different consequences for permissions, audit
history, and data lifecycle. They must not be treated as
interchangeable.

## 8. Open lifecycle cases

The architecture must accommodate explicit policies for:

- A person leaving a household.
- A household being dissolved.
- A collaborative participant being removed from a household-owned
  resource.
- A personal identity being deleted.
- Household-owned records needing continued stewardship.
- Records that refer to another person's information.
- Private household records left behind by a departed member.

Household data stays household-owned when a member leaves, and
attribution is preserved. The detailed departure, dissolution,
retention, recovery, and backup policies are still open and must be
defined before those features ship.
