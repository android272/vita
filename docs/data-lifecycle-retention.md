# Data Lifecycle and Retention

## 1. Purpose

Ownership, access, household membership, identity state, and record
retention are separate concerns. Changes to one must not cause
accidental changes to the others.

The seven lifecycle areas that need explicit policy are:

1.  Suspension and deactivation.
2.  Deletion and recovery.
3.  Household departure and dissolution.
4.  Household retention.
5.  Personal retention.
6.  Audit retention.
7.  Backups and restoration.

Those policies are still open. They must be defined before deletion or
departure features ship. This document records what is already decided
and lists the open policy work. It does not invent retention windows,
recovery periods, or departure outcomes.

## 2. Revoking access

Revoking a person's permissions or management relationship changes what
they may access. It does not:

- Transfer ownership.
- Delete records.
- Rewrite historical authorship.
- Remove the fact that the person previously created or modified a
  record.
- Grant continued access because the person was the creator.

Authorization changes must take effect for subsequent requests,
including relevant cached, background, and file-access paths.

`createdById` remains attribution after access is revoked.

## 3. Household departure

Removing a person from a household must not silently delete or transfer
that person's personal data.

Household data stays household-owned when a member leaves. Contributions
and attribution are not discarded because membership changes.

The product still must decide the detailed policy for:

- A member leaving a household, including private household records
  left behind by that member.
- A household being dissolved.
- A household that has no remaining active members.
- A collaborative participant being removed from a household-owned
  resource.

These cases should not be resolved by assuming the creator owns the
resource. The departure and dissolution policy itself is still open.

## 4. Collaborative participation

Removing a participant from a household-owned resource should update
access and participation without silently rewriting the record's
ownership or contribution history.

Whether a participant's contributions can be removed, retained, or
exported depends on the module and the still-open lifecycle policy.
Collaboration remains an interaction and attribution layer, not a third
ownership scope.

## 5. Suspension, deactivation, and deletion

Identity deactivation, login disablement, suspension, and deletion are
distinct operations.

The implementation must eventually define:

- What happens to personal records.
- What happens to household-owned records.
- What happens to references from other people's records.
- What happens to authentication credentials and sessions.
- What happens to audit records.
- What happens to documents and backups.
- What recovery window, if any, applies.

Deleting authentication credentials must not accidentally delete the
underlying User identity or records unless an explicit deletion process
requires it. A non-login identity can later activate login without
losing records.

The deletion, recovery, suspension, and deactivation policies are still
open.

## 6. Retention

Household retention, personal retention, and audit retention are
separate lifecycle areas. Their periods and rules are still open.

Audit history has a retention policy separate from ordinary module-record
retention. Deleting a record must not silently erase associated audit
events. An audit entry may retain a non-content reference or historical
descriptor when the original resource is no longer available.

Do not invent a single retention period for health data, household
records, or audit events.

## 7. Data transfer and export

Vita should eventually support appropriate export and transfer
workflows. These must preserve ownership and attribution semantics and
must not expose records the requesting user is not authorized to access.

## 8. Backups and restoration

Backup expiration, restore handling, and deletion guarantees are a
lifecycle area of their own. They remain open, including how restored
data interacts with later deletion or departure.

## 9. Open policy decisions

The following require explicit decisions before deletion or departure
features ship:

- Suspension and deactivation behavior.
- Deletion and recovery windows.
- Household departure and dissolution, including private records left
  behind by a departed member.
- Household retention.
- Personal retention.
- Audit retention.
- Backup expiration, restoration, and deletion guarantees.
- Legal holds and applicable data-retention obligations.

See [open-questions.md](open-questions.md). Do not treat any of these as
settled.
