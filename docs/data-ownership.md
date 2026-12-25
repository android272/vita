# Data Ownership and Attribution

## 1. Purpose

Vita must distinguish whose information a record represents, which scope
owns it, and who performed actions on it.

Ownership must never be inferred from the logged-in user, record
creator, or person who last modified the record.

## 2. Ownership scopes

Vita supports three foundational ownership scopes.

### 2.1 Personal data

Personal data belongs to an individual User.

Examples include:

-   A person's private food log.
-   Their medical records and appointments.
-   Personal documents.
-   Personal recipes or collections, when the module supports personal
    ownership.

The owner controls sharing through the authorization system, subject to
legitimate account-management arrangements and applicable restrictions.

### 2.2 Household data

Household data belongs to a household rather than an individual member.

Examples include:

-   A shared pantry.
-   Household shopping lists.
-   Shared household resources.
-   A family meal plan, where the module defines it as household-owned.

Household data must not accidentally become the personal property of
whichever member created it.

### 2.3 Collaborative data

Collaborative data supports multiple participants contributing to or
maintaining a resource.

A collaborative record must have an explicit ownership model or owning
scope. Participants and contributors are tracked separately from
ownership.

The exact model may vary by module. Collaboration does not imply that
every participant has identical permissions.

## 3. Ownership, subject, creator, and modifier

These are distinct attributes and should not be collapsed into one
generic user reference.

Conceptually, records may need to identify:

-   **Owner / owning scope:** The User, household, or collaborative
    scope to which the record belongs.
-   **Subject:** The person the information is about, where applicable.
-   **Created by:** The User or system process that created the record.
-   **Last modified by:** The actor responsible for the latest change.
-   **Participants / contributors:** Other people associated with the
    record.
-   **Access context:** The authority under which an actor performed the
    operation, where useful for audit and provenance.

Not every record needs every field, but the data model must preserve the
distinctions.

For example, an appointment created by Andrew for Carla is Carla's
appointment. Andrew is its creator, not its owner.

## 4. Authorization follows ownership and scope

Access is evaluated against the record's owner or owning scope, not
merely the actor who created it.

If Andrew creates a record on Carla's behalf and later loses access to
Carla's data, he must not retain access solely because he is the
creator.

Similarly, removing a household member must not automatically transfer
household-owned resources to that member or to another member without an
explicit lifecycle operation.

## 5. Module-defined ownership defaults

Each module must define its intended ownership patterns and sensible
defaults.

Examples:

-   Pantry: normally household-owned.
-   Shopping Lists: normally household-owned or collaborative.
-   Recipes: may be personal or household-owned.
-   Meal Planning: may support household and collaborative plans.
-   Food Log: normally personal, with deliberate sharing.
-   Care: normally personal to the patient/subject, even when another
    person manages appointments or records.

These are illustrative defaults, not hard-coded universal rules. A
module may support more than one ownership scope.

## 6. Data transfer, copying, and references

Copying, transferring, or linking records between ownership scopes must
be explicit.

The system should distinguish:

-   Moving a record to a different owner or scope.
-   Creating a copy under another owner or scope.
-   Linking to a record without changing ownership.
-   Adding or removing a participant.

These operations have different consequences for permissions, audit
history, and data lifecycle. They must not be treated as
interchangeable.

## 7. Open lifecycle cases

The architecture must accommodate explicit policies for:

-   A user leaving a household.
-   A household being dissolved.
-   A collaborative resource losing a participant.
-   A personal account being deleted.
-   Household-owned records needing continued stewardship.
-   Records that refer to another person's information.

Detailed behavior can be defined as the product and modules mature, but
ownership scope must be explicit enough to support it.
