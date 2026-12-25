# Data Lifecycle and Retention

## 1. Purpose

Ownership, access, household membership, account state, and record
retention are separate concerns. Changes to one must not cause
accidental changes to the others.

## 2. Revoking access

Revoking a user's permissions or management relationship changes what
they may access. It does not:

-   Transfer ownership.
-   Delete records.
-   Rewrite historical authorship.
-   Remove the fact that the user previously created or modified a
    record.
-   Grant continued access because the user was the creator.

Authorization changes must take effect for subsequent requests,
including relevant cached, background, and file-access paths.

## 3. Household departure

Removing a user from a household must not silently delete or transfer
their personal data.

Household-owned resources need an explicit policy for continued
ownership and stewardship. The product must decide what happens when:

-   A member leaves a household.
-   A household is dissolved.
-   A household has no remaining active members.
-   A collaborative resource loses a participant.

These cases should not be resolved by assuming the creator owns the
resource.

## 4. Collaborative data

Removing a participant from a collaborative resource should update
access and participation without silently rewriting the record's
ownership or contribution history.

Whether a participant's contributions can be removed, retained, or
exported depends on the module and applicable policy.

## 5. Account deactivation and deletion

Account deactivation, login disablement, and account deletion are
distinct operations.

The implementation must define:

-   What happens to personal records.
-   What happens to household-owned records.
-   What happens to collaborative records.
-   What happens to references from other users' records.
-   What happens to authentication credentials and sessions.
-   What happens to audit records.
-   What happens to documents and backups.

Deleting authentication credentials must not accidentally delete the
underlying User identity or records unless an explicit account-deletion
process requires it.

## 6. Audit retention

Audit history has a retention policy separate from ordinary module data.

Deleting a record must not silently erase associated audit events. An
audit entry may retain a non-content reference or historical descriptor
when the original resource is no longer available.

The exact balance among accountability, data minimization, legal
obligations, and deletion requests requires policy review.

## 7. Data transfer and export

Vita should eventually support appropriate export and transfer
workflows. These must preserve ownership and attribution semantics and
must not expose records the requesting user is not authorized to access.

## 8. Open policy decisions

The following require explicit decisions before production use:

-   Retention periods for ordinary records and audit events.
-   Account deletion and recovery windows.
-   Household dissolution behavior.
-   Stewardship of household-owned resources.
-   Collaborative-resource behavior after participant departure.
-   Backup expiration and deletion guarantees.
-   Legal holds and applicable data-retention obligations.
