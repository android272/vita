# Audit and Access History

## 1. Purpose

Vita maintains a mandatory audit service that records meaningful access
and changes across modules. Users must be able to inspect activity
involving their own information.

Audit logging is a Core responsibility, not an optional module feature.

## 2. Mandatory and non-disableable

-   Audit logging cannot be disabled by ordinary users or individual
    modules.
-   Hiding the access-history interface does not disable recording.
-   Notification preferences do not affect audit recording.
-   Modules must report relevant events through the shared audit
    contract.
-   Ordinary application controls must not permit silent alteration or
    erasure of audit history.

The audit service should be implemented as foundational infrastructure,
not as an ordinary installable or disableable module. Its user interface
belongs in account settings or another Core-level privacy/security area.

## 3. User-visible access history

A data owner should be able to review meaningful activity involving
their information.

An audit entry should capture, as applicable:

-   Actor: the User or system process responsible.
-   Time: when the event occurred.
-   Action: viewed, created, modified, deleted, downloaded, permission
    changed, or another meaningful event.
-   Resource: the specific record, document, or object involved.
-   Module: the module that owns or exposed the resource.
-   Ownership context: the User, household, or collaborative scope
    affected.
-   Access scope: whether standard or sensitive information was
    accessed, where this can be determined reliably.
-   Context: whether the event was a direct user action, automated
    process, integration, or administrative operation.

The system should avoid recording the contents of private notes,
documents, credentials, or other sensitive payloads in the audit event
itself.

## 4. Navigable audit entries

Where possible, an audit entry should reference the exact resource
accessed. Selecting the entry should navigate directly to that resource
if it still exists and the viewer is currently authorized to access it.

Navigation must perform a fresh authorization check. The audit log must
not become a way to bypass revoked permissions.

If a resource has been deleted or is no longer available, the history
entry may remain and explain the historical event without exposing
deleted content.

## 5. Record access versus sensitive-field access

Opening a record does not necessarily mean every field was viewed.

Where technically practical, the audit model should distinguish ordinary
record access from access to sensitive fields, restricted content, or
protected attachments.

The system must not claim that a user read private notes if the system
only knows that the user opened the surrounding record.

## 6. Human and automated activity

Automated synchronization, background jobs, integrations, and scheduled
processes should be distinguishable from human access.

Audit events should identify the acting User when a human initiated the
operation and identify the relevant system process or integration when
the operation was automated.

## 7. Audit visibility and protection

-   Users can view activity involving their own data.
-   A manager does not automatically inherit access to another person's
    audit history.
-   Server administration does not automatically grant ordinary in-app
    permission to browse everyone's personal access history.
-   Significant administrative and permission changes are audited.
-   Audit records should be append-only from the application's
    perspective.
-   Corrections should be represented as additional events rather than
    silent edits.

The exact administrative oversight and audit-retention mechanisms
require further security design.

## 8. Audit limitations

The application audit service can only reliably record activity that
passes through instrumented Vita components. Direct database inspection,
filesystem access, backup copying, memory inspection, or other
server-level access may not be visible to it.

Vita must not imply that its application audit log provides complete
surveillance of a technically privileged server administrator.

## 9. Retention and deletion

Audit retention must be governed separately from ordinary module-record
retention. Deleting a record must not silently erase the fact that the
record existed or that an access event occurred.

Exact retention periods, legal requirements, export behavior, and
account-deletion handling remain open for policy and technical review.
