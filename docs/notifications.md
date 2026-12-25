# Privacy Notifications

## 1. Purpose

Vita separates mandatory audit recording from optional notification
delivery.

The audit service records meaningful activity. The notification service
decides whether, when, and how a user should be informed.

Disabling or reducing notifications must never disable or reduce audit
recording.

## 2. Event-driven design

Modules publish meaningful events through Core. The notification service
evaluates the event, its module, the affected owner or owners, and the
user's preferences.

Modules should declare which events are meaningful enough to be eligible
for notification. A simple view of a shared pantry may not warrant an
interruption, while a change to a sensitive care record may.

## 3. Module-specific preferences

Notification preferences should be configurable by module and, where
useful, by event category.

Possible categories include:

-   Access or viewing.
-   Creation.
-   Modification.
-   Deletion.
-   Download or export.
-   Permission or sharing changes.
-   Sensitive-information access.

Not every module needs every category. Module designers should define
appropriate categories based on the module's purpose and real-world
privacy expectations.

## 4. Delivery preferences

The system may support delivery choices such as:

-   Immediate push notification.
-   In-app notification.
-   Daily summary.
-   Weekly summary.
-   No notification for selected event categories.

These are delivery choices only. The underlying audit entry remains
available in access history.

## 5. Avoiding notification overload

Modules should use sensible defaults that reflect normal usage.

Examples:

-   Pantry: ordinary views are generally not notification-worthy.
-   Shopping Lists: changes may matter more than views.
-   Care: access to selected sensitive information or important changes
    may merit notification.
-   Food Log: users may want more visibility into access, depending on
    how they share it.

These are illustrative examples. Final defaults belong in module design.

## 6. Sensitive notification content

Notifications must not disclose sensitive content to people who can see
a device's lock screen or notification preview.

For sensitive events, a discreet message may indicate that activity
occurred in a private module and direct the user to Vita for details.

The notification itself must be authorized and scoped so it does not
leak protected record names, notes, or other fields.

## 7. Ownership and recipients

Notifications should be directed to the relevant data owner or
authorized recipients according to the event and their preferences.

A manager's action on behalf of another user should not cause the
manager to become the data owner. The affected owner's notification
preferences should be evaluated independently.

## 8. Reliability and deduplication

The implementation should consider duplicate event delivery, retries,
batching, rate limiting, and summary generation. These are technical
concerns that should not compromise the underlying audit record.

## 9. Module contract

Each module should declare:

-   Which events it emits.
-   Which events are eligible for notifications.
-   Which event categories users can configure.
-   Whether event content may be sensitive.
-   What information may safely appear in notification previews.

Core owns delivery preferences and delivery mechanisms; modules define
domain relevance.
