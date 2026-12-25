# Audit and Access History

## 1. Purpose

Vita maintains a mandatory audit service that records meaningful access
and changes across modules. Users must be able to inspect activity
involving their own information.

Audit logging is a required Core service, not an optional module
feature.

## 2. Mandatory and non-disableable

- Audit logging cannot be disabled by ordinary users or individual
  modules.
- Hiding the access-history interface does not disable recording.
- Notification preferences do not affect audit recording.
- Modules must report relevant events through the shared audit
  contract.
- Ordinary application controls must not permit silent alteration or
  erasure of audit history.

The audit service should be implemented as foundational infrastructure,
not as an ordinary installable or disableable module. Its user interface
belongs in account settings or another Core-level privacy/security area,
and that interface may be hidden.

## 3. Minimum recorded events

At minimum, audit records:

- Data creation, modification, and deletion.
- Permission and management changes.
- Administrative actions.
- Downloads and exports.
- Sensitive-data access.

Ordinary household reads are aggregated or excluded so they do not
create audit noise.

The implementation records Sensitive reads, cross-user personal reads,
and cross-user private reads as individual entries. Repeated views of
the same resource by the same actor inside a five-minute window do not
insert another row. Ordinary Standard household reads are excluded.
Downloads and exports are always recorded.

## 4. User-visible access history

A data owner should be able to review meaningful activity involving
their information.

An audit entry should capture, as applicable:

- Actor: the User identity or system process responsible.
- Time: when the event occurred.
- Action: created, modified, deleted, downloaded, exported, permission
  changed, Sensitive data accessed, or another meaningful event.
- Resource: the specific record, document, or object involved.
- Module: the module that owns or exposed the resource.
- Ownership context: the User identity or household affected.
- Access scope: whether Standard or Sensitive information was
  accessed, where this can be determined reliably.
- Context: whether the event was a direct user action, automated
  process, integration, or administrative operation.

The system should avoid recording the contents of private notes,
documents, credentials, or other Sensitive payloads in the audit event
itself. Entries keep a minimal payload.

Who in a household may see audit and access history for household-owned
records is still open. See [open-questions.md](open-questions.md). Do
not invent that visibility rule here.

## 5. Navigable audit entries

Where possible, an audit entry should reference the exact resource
accessed. Selecting the entry should navigate directly to that resource
if it still exists and the viewer is currently authorized to access it.

Navigation must perform a fresh authorization check. The audit log must
not become a way to bypass revoked permissions.

If a resource has been deleted or is no longer available, the history
entry may remain and explain the historical event without exposing
deleted content.

## 6. Record access versus later field access

Opening a record does not necessarily mean every field was viewed.

The initial audit model records Sensitive-data access at record level,
where that access can be determined reliably. Distinguishing access to
individual Sensitive fields is a later capability, aligned with
field-level sensitivity.

The system must not claim that a user read private notes if the system
only knows that the user opened the surrounding record.

## 7. Human and automated activity

Automated synchronization, background jobs, integrations, and scheduled
processes should be distinguishable from human access.

Audit events should identify the acting User identity when a human
initiated the operation and identify the relevant system process or
integration when the operation was automated.

## 8. Audit visibility and protection

- Users can view activity involving their own personal data.
- A manager does not automatically inherit access to another person's
  audit history.
- Server administration does not automatically grant ordinary in-app
  permission to browse everyone's personal access history.
- Household audit visibility for household-owned records is still
  open.
- Significant administrative, permission, and management changes are
  audited.
- An admin password reset is visible to the affected user in their own
  access history. The remaining risk is that an admin can still set a
  new password; the audit record discloses that action and does not
  store the secret.
- Audit records should be append-only from the application's
  perspective.
- Corrections should be represented as additional events rather than
  silent edits.

Audit retention is one of the seven lifecycle areas. The retention
policy itself is still open.

## 9. Audit limitations

The application audit service can only reliably record activity that
passes through instrumented Vita components. Direct database inspection,
filesystem access, backup copying, memory inspection, or other
server-level access may not be visible to it. A PostgreSQL trigger
rejects `UPDATE` and `DELETE` on `AuditEvent`, which stops ordinary
application writes. A server operator with direct database access can
still disable that trigger; that access is outside application audit
visibility.

Vita must not imply that its application audit log provides complete
surveillance of a technically privileged server administrator.

## 10. Retention and deletion

Audit history has a retention policy separate from ordinary module-record
retention. Deleting a record must not silently erase the fact that the
record existed or that an access event occurred.

Exact retention periods, legal requirements, export behavior, and
deletion handling remain open for policy and technical review. They
must be decided before deletion features ship.
